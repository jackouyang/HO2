// Domain routing and title retrieval. No hand-selected papers or per-topic results.
import {createGunzip} from 'node:zlib'
import {Readable} from 'node:stream'
import {pipeline} from 'node:stream/promises'
import {hash,ensure} from './workspace.mjs'
const simple=s=>s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[-_/]/g,' ')
const stop=new Set('the a an with for from and or in of as to by how do does can using use based are what is research study empirical evidence results review survey benchmark benchmarks languages language findings limitations'.split(' '))
const words=s=>simple(s).match(/[\p{L}\d]+/gu)?.filter(w=>w.length>1&&!stop.has(w)).map(w=>w.replace(/ies$/,'y').replace(/s$/,''))||[]
const model=/\b(?:llms?|(?:large |pretrained |neural |generative )?language models?|chatgpt|gpt\d*|llama|generative ai|transformers?|bert|t5|foundation models?)\b|大语言模型|大模型/i
export const isNLP=t=>model.test(simple(t))||/\bnlp\b|computational linguistics|machine translation|natural language processing|自然语言处理|机器翻译/i.test(t)
export async function planScope(topic,ask,zh){
 const prompt='Plan a scholarly review of this question: '+topic+
  '\nReturn only compact JSON {"title":"short neutral title","focus":[["central concept","synonym"],["second essential concept","alias"]],"facets":[{"name":"section title","terms":"search terms"}]}. Use 1 or 2 essential subject groups. The first group MUST be the most distinctive specific subject, not a model name or generic field. Include singular forms. Propose 3 to 5 non-overlapping facets matching the requested subquestions, with compact search keywords. Cover all requested perspectives. No papers or citations. Title and section names in '+(zh?'Chinese':'English')+', search terms and focus in English.'
 const raw=await ask('scope',prompt,470)
 const clean=(x,n)=>typeof x==='string'?x.replace(/[^\p{L}\p{M}\d &’',/–-]/gu,' ').replace(/\s+/g,' ').trim().slice(0,n):''
 let obj
 try{obj=JSON.parse(raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1))}catch{return null}
 const focus=Array.isArray(obj?.focus)?obj.focus.filter(Array.isArray).map(g=>g.map(x=>clean(x,54)).filter(x=>x.length>1).slice(0,5)).filter(g=>g.length).slice(0,2):[]
 const facets=Array.isArray(obj?.facets)?obj.facets.map(f=>({name:clean(f?.name,76),terms:clean(f?.terms,260).split(',')[0].split(' ').slice(0,7).join(' ').trim()})).filter(f=>f.name&&f.terms).slice(0,5):[]
 if(!focus.length||facets.length<2)return null
 if(focus.length===2&&focus[0].some(x=>model.test(x))&&!focus[1].some(x=>model.test(x)))focus.reverse()
 return {focus,facets,title:clean(String(obj.title||'').replace(/:\s*/g,' – '),115)||topic,nlp:isNLP(topic)||focus.flat().some(isNLP)}
}
export function affinity(title,scope){
 const t=simple(title),bag=new Set(words(title))
 const hits=scope.focus.map(g=>g.some(x=>{
  const q=simple(x),tokens=words(q)
  if(model.test(q)&&q.split(' ').length<=3&&model.test(t))return true
  return t.includes(q)&&q.length>3||tokens.length>0&&tokens.every(k=>bag.has(k))
 }))
 const per=scope.facets.map(f=>new Set(words(f.terms+' '+f.name).filter(w=>bag.has(w))).size)
 return {hits,per,score:30*Number(hits[0])+20*Number(hits[1]||false)+Math.min(8,Math.max(...per)*2)+Number(model.test(t)&&scope.nlp)*5}
}
export function orderPool(pool,scope,ranking=[]){
 if(!scope)return pool
 const ranks=new Map(ranking.map((id,i)=>[id,i]))
 const scored=pool.map(p=>({p,...affinity(p.title,scope)}))
 const core=scored.filter(x=>x.hits.every(Boolean))
 return scored.filter(x=>core.length<3||x.hits[0]||x.hits[1]&&Math.max(...x.per)>=2).sort((a,b)=>{
  const value=x=>x.score+(ranks.has(x.p.id)?11/(1+ranks.get(x.p.id)/8):0)+Math.max(0,Math.min(4,(x.p.year-2018)/2)||0)
  return value(b)-value(a)
 }).map(x=>x.p)
}
// Allocate an early retrieval slot to each distinct aspect, without selecting weak
// one-word matches simply to fill a section. Keep the remaining rank order intact.
export function diversify(ordered,scope){
 if(!scope)return ordered
 const common=new Set(words(scope.focus.flat().join(' ')+' model models large llm llms transformer'))
 const first=new Set()
 for(const f of scope.facets){
  const cues=[...new Set(words(f.name+' '+f.terms))].filter(w=>!common.has(w)&&w.length>2)
  let best,value=0
  for(const [k,p] of ordered.entries()){
   if(first.has(p))continue
   const keys=words(p.title)
   const n=cues.filter(w=>keys.some(key=>key===w||w.length>=7&&key.startsWith(w.slice(0,6)))).length
   const direct=affinity(p.title,scope).hits.every(Boolean)
   if(!direct&&n<2)continue
   const score=n*3+Number(direct)-k/Math.max(1,ordered.length)
   if(n&&score>value){best=p;value=score}
  }
  if(best)first.add(best)
 }
 return [...new Set([...first,...ordered])]
}
export function aclRecord(s,from){
 if(!/^@(?:inproceedings|article)\{/i.test(s))return
 const field=name=>s.match(new RegExp('^\\s*'+name+'\\s*=\\s*"([^"]+)"','mi'))?.[1]||''
 const year=Number(field('year')),record=field('url'),doi=field('doi').toLowerCase()
 if(!year||from&&year<from||!/^https:\/\/aclanthology\.org\/[a-z0-9.-]+\/$/i.test(record)||!/^10\.\d{4,9}\/[-._;()/:a-z0-9]+$/i.test(doi))return
 const title=field('title').replace(/[{}]/g,'').replace(/\\&/g,'&').replace(/\s+/g,' ').trim()
 if(!title||title.length>450||/^(?:retracted|withdrawn|front matter|proceedings of)\b/i.test(title))return
 return {id:hash(doi),doi,record,year,title,type:'article',provider:'ACL Anthology',query:'ACL Anthology',links:[record.slice(0,-1)+'.pdf']}
}
// Stream the official compact export once per research job. Retain a bounded shortlist.
export async function academicIndex(scope,from,signal){
 if(!scope?.nlp)return []
 const ctrl=AbortSignal.any([signal,AbortSignal.timeout(60000)])
 const response=await fetch('https://aclanthology.org/anthology.bib.gz',{signal:ctrl,redirect:'error'})
 ensure(response.ok,'ACL HTTP '+response.status)
 const decoder=new TextDecoder(),rows=[]
 let carry='',size=0
 function scan(s){
  const title=s.match(/\btitle\s*=\s*"([^"]+)"/i)?.[1]?.replace(/[{}]/g,'')
  if(!title)return
  const a=affinity(title,scope)
  if(!a.hits[0]&&!(a.hits[1]&&Math.max(...a.per)>=3))return
  const p=aclRecord(s,from)
  if(p)rows.push({p,score:a.score+Math.max(0,Math.min(5,(p.year-2018)/2))})
  if(rows.length>300)rows.sort((x,y)=>y.score-x.score).splice(150)
 }
 await pipeline(Readable.fromWeb(response.body),createGunzip(),async stream=>{
 for await(const b of stream){
  ctrl.throwIfAborted();size+=b.length;ensure(size<=140*1024*1024,'ACL export size')
  const parts=(carry+decoder.decode(b,{stream:true})).split(/\r?\n(?=@\w+\{)/)
  carry=parts.pop();ensure(carry.length<1024*1024,'ACL record length')
  for(const s of parts)scan(s)
 }
 },{signal:ctrl})
 scan(carry+decoder.decode())
 return rows.sort((a,b)=>b.score-a.score).slice(0,60).map(x=>x.p)
}
