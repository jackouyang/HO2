import {join} from 'node:path'
import {existsSync,writeFileSync,mkdirSync} from 'node:fs'
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {ensure,save,hash,json} from './workspace.mjs'
import {estimate,fit,clip} from './context.mjs'

const clean=(x,n=512)=>String(x??'').replace(/<[^>]{0,500}>/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/[\s\x00-\x1f]+/g,' ').trim().slice(0,n)
function abstract(inv){
 const out=[]
 for(const [word,positions] of Object.entries(inv||{})){
  if(Array.isArray(positions))for(const i of positions)if(Number.isInteger(i)&&i>=0&&i<5000)out[i]=word
 }
 return out.join(' ')
}
function record(provider,x){
 const a=provider==='OpenAlex',c=provider==='Crossref'
 const title=clean(a?x.title:c?x.title?.[0]:x.title)
 if(!title)return
 const d=clean(x.doi||x.DOI,320).replace(/^https?:\/\/(dx\.)?doi\.org\//i,'').toLowerCase()
 const doi=/^10\.\d{4,9}\/\S+$/i.test(d)?d:''
 const year=Number(a?x.publication_year:c?x.issued?.['date-parts']?.[0]?.[0]:x.pubYear)||null
 const authors=clean(a?x.authorships?.map(k=>k.author?.display_name).join(', '):c?x.author?.map(k=>k.name||[k.given,k.family].filter(Boolean).join(' ')).join(', '):x.authorString)
 const venue=clean(a?x.primary_location?.source?.display_name:c?x['container-title']?.[0]:x.journalInfo?.journal?.title,180)
 const text=clean(a?abstract(x.abstract_inverted_index):c?x.abstract:x.abstractText,16000)
 const url=doi?'https://doi.org/'+encodeURI(doi).replaceAll('#','%23').replaceAll('?','%3F'):a&&/^https:\/\/openalex\.org\/W\d+$/.test(x.id)?x.id:!a&&!c&&/^\w+$/.test(x.id)&&/^\w+$/.test(x.source)?'https://europepmc.org/article/'+x.source+'/'+x.id:''
 if(!url)return
 return {id:hash(doi||url),title,authors,year,doi,venue,url,provider,retracted:!!x.is_retracted||/retracted publication/i.test(x.pubType||''),kind:text?'abstract':'metadata',pages:text?[text]:[]}
}
export const providers={'OpenAlex':q=>['https://api.openalex.org/works',{search:q,per_page:12,select:'id,doi,title,authorships,publication_year,primary_location,abstract_inverted_index,is_retracted'}],
 'Crossref':q=>['https://api.crossref.org/works',{'query.bibliographic':q,rows:12,select:'DOI,title,author,container-title,issued,abstract'}],
 'Europe PMC':q=>['https://www.ebi.ac.uk/europepmc/webservices/rest/search',{query:q,format:'json',resultType:'core',pageSize:12}]}
async function lookup(name,q,get,signal){
 const [host,params]=providers[name](q),url=new URL(host)
 url.search=new URLSearchParams(params)
 const res=await get(url,{redirect:'error',signal:AbortSignal.any([AbortSignal.timeout(13000),...(signal?[signal]:[])]),headers:{accept:'application/json','user-agent':'HO2-Desktop/1.4'}})
 if(!res.ok){await res.body?.cancel();throw Error('HTTP '+res.status)}
 const parts=[]
 let n=0
 for await(const block of res.body){n+=block.length;ensure(n<=5*1024*1024,'响应过大');parts.push(block)}
 const data=JSON.parse(Buffer.concat(parts).toString())
 const rows=data.results||data.message?.items||data.resultList?.result
 ensure(Array.isArray(rows),'返回格式未知')
 return rows.map(x=>record(name,x)).filter(Boolean)
}
export async function findPapers({q,provider,from},get=fetch,signal){
 ensure(typeof q==='string'&&q.trim()&&q.length<=240,'输入 1–240 字的公开检索词')
 ensure(provider==='all'||Object.hasOwn(providers,provider),'请选择学术索引')
 ensure(!from||Number.isInteger(from)&&from>=1000&&from<=new Date().getFullYear()+1,'请输入有效年份')
 const names=provider==='all'?Object.keys(providers):[provider]
 const responses=await Promise.allSettled(names.map(name=>lookup(name,q.trim(),get,signal)))
 signal?.throwIfAborted()
 const records=new Map(),errors=[]
 responses.forEach((res,i)=>{
  if(res.status==='rejected'){errors.push(names[i]+' · '+res.reason.message);return}
  for(const paper of res.value){
   if(from&&paper.year<from)continue
   const prev=records.get(paper.id)
   if(!prev)records.set(paper.id,paper)
   else{
    const best=(prev.pages[0]?.length||0)>=(paper.pages[0]?.length||0)?prev:paper
    records.set(paper.id,{...best,retracted:paper.retracted||prev.retracted})
   }
  }
 })
 return {records:[...records.values()].sort((a,b)=>Number(a.retracted)-Number(b.retracted)||b.pages.length-a.pages.length),errors}
}
function pdfPages(bytes){
 return new Promise((resolve,reject)=>{
  const child=spawn(process.platform==='win32'?'python':'python3',['-I','-B',join(import.meta.dirname,'scholar_pdf.py')],{windowsHide:true,timeout:20000,stdio:['pipe','pipe','pipe']})
  const out=[]
  let size=0
  child.once('error',()=>reject(Error('PDF 导入需要 Python 与 pypdf')))
  child.stdin.on('error',()=>{})
  child.stdout.on('data',buf=>{size+=buf.length;if(size>8*1024*1024)child.kill();else out.push(buf)})
  child.stderr.resume()
  child.once('close',code=>{
   try{
    if(code)throw Error()
    resolve(JSON.parse(Buffer.concat(out).toString()))
   }catch{reject(Error('未能解析 PDF，请检查加密、页数或本机 pypdf 安装'))}
  })
  child.stdin.end(bytes)
 })
}
export async function importPaper({name,base64}){
 ensure(typeof name==='string'&&/^[^\\/\0\r\n]{1,190}\.(pdf|txt|md|csv|tsv)$/i.test(name),'支持 PDF、TXT、Markdown 与 CSV/TSV')
 ensure(typeof base64==='string'&&base64.length<=11200000,'文件过大')
 const bytes=Buffer.from(base64,'base64')
 ensure(bytes.length&&bytes.length<=8*1024*1024,'每个文件最多 8 MiB')
 const pdf=/\.pdf$/i.test(name)
 if(pdf)ensure(bytes.subarray(0,1024).includes('%PDF-'),'无效 PDF')
 const pages=pdf?await pdfPages(bytes):[new TextDecoder('utf-8',{fatal:true}).decode(bytes)]
 ensure(pages.some(s=>s.trim())&&!pages.some(s=>s.includes('\0')),'没有可用文字，扫描件需要先做 OCR')
 ensure(pages.reduce((n,s)=>n+s.length,0)<=1200000,'文档提取后超过 120 万字符')
 return {id:hash(bytes),title:name,kind:pdf?'pdf':'text',provider:'本地',pages}
}
export function splitPaper(paper){
 const chunks=[]
 paper.pages.forEach((page,i)=>{
  const text=page.replace(/\s+/g,' ').trim()
  for(let start=0;start<text.length;){
   let end=Math.min(start+1150,text.length)
   if(end<text.length){
    const match=[...text.slice(start+700,end).matchAll(/[。！？]|[.!?]\s/g)].at(-1)
    if(match)end=start+700+match.index+1
   }
   chunks.push({page:i+1,part:chunks.length+1,text:text.slice(start,end)})
   if(end===text.length)break
   start=end-150
  }
 })
 return chunks
}
const common=new Set('a and how for these those what where this with the that from about are does explain summary summarize compare give their results please'.split(' '))
function words(text){
 const terms=[]
 for(const [s] of text.normalize('NFKC').toLowerCase().matchAll(/[\p{Script=Han}]+|[\p{L}\p{N}]+/gu)){
  if(/^\p{Script=Han}/u.test(s)&&s.length>1){for(let i=1;i<s.length;i++)terms.push(s.slice(i-1,i+1))}
  else if(s.length>1&&!common.has(s))terms.push(s)
 }
 return terms
}
export function retrieve(library,{question,paperIds=[],digestAll=false,keywords='',limit=12},budget,rerank){
 ensure(Array.isArray(paperIds)&&paperIds.length<=12,'一次最多选择 12 份资料')
 const selected=paperIds.length?library.filter(p=>paperIds.includes(p.id)):library
 ensure(!paperIds.length||selected.length===new Set(paperIds).size,'文献库已变化，请重新选择')
 ensure(!digestAll||paperIds.length,'请先选择要总结的资料')
 const papers=selected.filter(p=>p.pages.length&&!p.retracted)
 const query=new Set(words(question+' '+keywords).slice(0,64)),df=new Map(),chunks=[]
 let total=0
 for(const paper of papers){
  const title=words(paper.title)
  const blocks=splitPaper(paper)
  for(const block of blocks){
   const tokens=words(block.text),tf=new Map()
   for(const t of tokens)if(query.has(t))tf.set(t,(tf.get(t)||0)+1)
   for(const t of title)if(query.has(t))tf.set(t,(tf.get(t)||0)+2)
   for(const t of tf.keys())df.set(t,(df.get(t)||0)+1)
   total+=tokens.length
   chunks.push({paper,block,tf,length:tokens.length,last:block.part===blocks.length})
  }
 }
 const avg=total/chunks.length||1
 for(const c of chunks){
  let score=0
  for(const [term,f] of c.tf){
   const n=df.get(term)
   score+=Math.log(1+(chunks.length-n+.5)/(n+.5))*f*2.2/(f+1.2*(.25+.75*c.length/avg))
  }
  c.score=score+(digestAll?(c.block.part===1?5:c.last?3:.01):0)
 }
 if(rerank)rerank(chunks)
 const sorted=chunks.filter(c=>c.score>0).sort((a,b)=>b.score-a.score)
 const available=new Set(sorted.map(c=>c.paper.id)).size
 const counts=new Map(),items=[],seen=new Set()
 // Cover different works before adding more passages from the same work.
 for(let round=0;round<6&&items.length<limit;round++)for(const {paper:p,block:b,rank} of sorted){
  if((counts.get(p.id)||0)!==round||seen.has(p.id+':'+b.part)||items.length>=limit)continue
  const id=items.length+1,location=p.kind==='abstract'?'摘要片段 '+b.part:p.kind==='pdf'?'第 '+b.page+' 页 · 片段 '+b.part:'片段 '+b.part
  const header='['+id+'] '+p.title.slice(0,170)+' '+(p.year||'')+' · '+location+'\n'
  const remaining=Math.max(1,Math.min(limit,available)-items.length)
  const n=fit(b.text,Math.floor(budget/remaining)-estimate(header)-8)
  if(n<Math.min(b.text.length,36))continue
  const text=clip(b.text,n)
  items.push({id,header,name:p.title,location,page:b.page,kind:'paper',paperId:p.id,url:p.url,authors:p.authors,year:p.year,doi:p.doi,venue:p.venue,text,rank})
  budget-=estimate(header+text)+8;counts.set(p.id,round+1);seen.add(p.id+':'+b.part)
 }
 return {items,scanned:selected.length,skipped:selected.length-papers.length,matched:counts.size,blocks:chunks.length}
}
export function collection(data,project){
 const dir=join(data,'scholar',project),file=join(dir,'library.json')
 function read(){return existsSync(file)?json(file):[]}
 function write(rows){
  ensure(rows.length<=500&&Buffer.byteLength(JSON.stringify(rows))<=16*1024*1024,'每个项目最多 500 份资料或 16 MiB 提取文本')
  save(file,rows)
 }
 return {read,add(rows){
  const old=read(),map=new Map(old.map(p=>[p.id,p]))
  for(const row of rows){
   const prev=map.get(row.id)
   if(prev&&prev.pages.length&&!row.pages.length&&!row.retracted)continue
   map.set(row.id,{...row,retracted:!!(prev?.retracted||row.retracted),saved:new Date().toISOString()})
  }
  write([...map.values()]);return map.size-old.length
 },remove(id){const old=read();ensure(old.some(p=>p.id===id),'未找到资料');write(old.filter(p=>p.id!==id))},
 export(){
  const papers=read();ensure(papers.length,'文献库为空')
  const bib=s=>String(s||'').replace(/[{}\\%#$&_~^]/g,m=>'\\'+m)
  const records=papers.map(p=>{
   const fields={title:p.title,author:p.authors?.replaceAll(', ',' and '),year:p.year,journal:p.venue,doi:p.doi,url:p.url,note:p.retracted?'Retraction flagged':p.provider}
   return '@misc{ho2'+p.id.slice(0,14)+',\n'+Object.entries(fields).filter(([,v])=>v).map(([k,v])=>'  '+k+' = {'+bib(v)+'}').join(',\n')+'\n}'
  })
  mkdirSync(dir,{recursive:true})
  const path=join(dir,'references-'+randomUUID().slice(0,8)+'.bib')
  writeFileSync(path,records.join('\n\n'),{flag:'wx'});return path
 }}
}
export const metadata=({pages,...p})=>({...p,preview:pages.join(' ').slice(0,320),length:pages.reduce((n,s)=>n+s.length,0),pageCount:pages.length})
