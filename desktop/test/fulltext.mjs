import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {hash,save,json} from '../workspace.mjs'
import fs from 'node:fs'
import {syncBuiltinESMExports} from 'node:module'
import {ResearchDesk} from '../research-desk.mjs'
import {auditClaim,checkParagraph,evidenceNote,fullText,mergePool,phrases,rankedIDs,synthesize} from '../fulltext.mjs'
import {identify,registry,discover,download} from '../paper-access.mjs'
import {consumer} from '../consumer.mjs'

const temporary=t=>{
 const root=resolve(import.meta.dirname,'../../.qset-local')
 mkdirSync(root,{recursive:true})
 const data=mkdtempSync(join(root,'test15-'))
 t.after(()=>rmSync(data,{recursive:true,force:true,maxRetries:3}))
 return data
}
const signal=new AbortController().signal
test('Crossref given and family names in Han script are verified in byline order',async()=>{
 const p={doi:'10.1234/p',title:'论文题名'}
 const record=await registry(p,signal,async()=>({message:{DOI:p.doi,title:[p.title],author:[{given:'平',family:'李'},{given:'小玲',family:'周'}]}}))
 assert.equal(identify(p,['论文题名 李平 周小玲 摘要'],record).authors,'李平; 周小玲')
})
test('a lost marker in a single-source correction always requires rechecking',async()=>{
 const text='The authors recommend working groups for potential cooperation.'
 const r=await synthesize({topic:'exchange',skill:{},profile:{context:8192,output:1250},step:()=>{},items:[1,2].map(id=>({id,text,claim:text})),ask:async (key,q)=>{
  if(key==='draft')return 'The authors prove cooperation succeeds [1].\n\nA second study presents a different view [2].'
  if(key==='verify-0')return 'DROP'
  if(key==='repair-0')return text
  if(key==='recheck-0')assert(q.includes(text+' [1]'))
  return 'PASS'
 }})
 assert.equal(r.decisions[0].action,'corrected')
 assert(r.answer.includes(text+' [1]'))
})
test('rate limited discovery uses only active open licenses and secure PDFs from Crossref',async()=>{
 const paper={DOI:'10.1234/test',title:['Paper'],published:{'date-parts':[[2025]]},link:[{URL:'https://example.org/test.pdf'}],license:[{URL:'https://creativecommons.org/licenses/by/4.0/'}]}
 const items=[paper,{...paper,license:[]},{...paper,link:[{URL:'http://example.org/test.pdf'}]},{...paper,title:['Retracted: Paper']}]
 const found=await discover('subject',2020,signal,async u=>{
  if(u.host==='api.openalex.org')throw Object.assign(Error('429'),{retry:5000})
  assert.equal(u.host,'api.crossref.org')
  return {message:{items}}
 })
 assert.equal(found.length,1)
 assert.equal(found[0].provider,'Crossref')
})
test('a narrower claim needs an independent pass and cannot add figures',async()=>{
 const item={id:7,claim:'Training always improved recall.',text:'The authors proposed training as a way to improve recall.'}
 const fix='The paper suggests training to improve recall.'
 const ask=verdict=>async key=>key==='check-single-7'?fix:verdict
 assert.equal(await auditClaim(item,ask('DROP')),undefined)
 assert.equal(await auditClaim(item,async()=>fix+' By 47%.'),undefined)
 const result=await auditClaim(item,ask('PASS'))
 assert.equal(result.claim,fix)
 assert.equal(result.id,item.id)
 assert.equal(result.corrected,true)
 assert.equal(item.claim,'Training always improved recall.')
})
test('a repeated paragraph cannot count as an additional result',async()=>{
 const text='One pilot reported benefits during the initial assessment but could not measure whether they persisted after the course ended [1].'
 const r=await synthesize({topic:'recall',skill:{},profile:{context:8192,output:1250},step:()=>{},items:[1,2].map(id=>({id,text,claim:text})),ask:async key=>key==='draft'?[text,text,'An additional experiment measured a delay [2].'].join('\n\n'):'PASS'})
 assert.equal(r.decisions[1].reason,'duplicate passage')
})
test('a brief file lock retries the checkpoint and permanent failures preserve the last version',t=>{
 const dir=temporary(t),file=join(dir,'checkpoint.json')
 save(file,{n:1})
 const move=fs.renameSync
 let tries=0
 try{
  fs.renameSync=(...args)=>{
   if(++tries===2)return move(...args)
   throw Object.assign(Error('locked'),{code:'EPERM'})
  }
  syncBuiltinESMExports()
  save(file,{n:2})
  assert.equal(tries,2)
  assert.throws(()=>save(file,{n:3}),{code:'EPERM'})
  assert.equal(tries,8)
  assert.equal(json(file).n,2)
  assert.deepEqual(fs.readdirSync(dir),['checkpoint.json'])
 }finally{fs.renameSync=move;syncBuiltinESMExports()}
})
test('full-text requires separate network and publisher consent and stays local for synthesis',t=>{
 const d=new ResearchDesk({data:temporary(t),connection:()=>({})})
 const submit=args=>d.act('p',{action:'add',kind:'fulltext',topic:'Example question',...args})
 assert.throws(()=>submit({}))
 assert.throws(()=>submit({online:true}))
 assert.throws(()=>submit({online:true,download:true,advisor:'claude',authorize:true}))
 assert.equal(submit({online:true,download:true}).jobs[0].kind,'fulltext')
})
test('planning keeps nested keyword arrays, drops malformed model chatter',()=>{
 assert.deepEqual(phrases('Here: [["a–b"],["test retrieval"],["test retrieval"],["bad/http"],1]'),['a-b','test retrieval'])
 assert.deepEqual(phrases('refusal'),[])
 assert.deepEqual(phrases(JSON.stringify(['"term phrase" application','“另一个观点” 研究'])),['term phrase application','另一个观点 研究'])
 assert.deepEqual(rankedIDs('[{"id":1,"reason":"2026"},2,3,0,0,7]',3),[1,2,0])
 assert.deepEqual(rankedIDs('[{"id":1,"reason":"2026',3),[])
 const a={title:'First paper',id:'a'},b={title:'First paper.',id:'b'}
 assert.deepEqual(mergePool([{rows:[a]},{rows:[b]}]),[a])
})
test('metadata screening drops retracted works, closed PDFs, pre-cutoff articles',async()=>{
 const x={doi:'https://doi.org/10.1234/abc',title:'Title of a paper',publication_year:2024,open_access:{is_oa:true,oa_url:'https://example.org/a.pdf'}}
 const a=await discover('topic',2020,signal,async()=>({results:[x,{...x,is_retracted:true},{...x,open_access:{is_oa:false}},{...x,publication_year:1997}]}))
 assert.equal(a.length,1)
 assert.equal(a[0].doi,'10.1234/abc')
})
test('registry DOI identity and thesis byline exclude committee members',async()=>{
 const p={title:'A study of learning',doi:'10.1234/example'}
 const reg=await registry(p,signal,async()=>{throw Error('offline')}).catch(()=>null)
 assert.equal(reg,null)
 await assert.rejects(registry(p,signal,async()=>({message:{DOI:p.doi,title:['Other work']}})),/mismatch/)
 const record=await registry(p,signal,async u=>{
  if(u.includes('crossref'))throw Error('no record')
  return {data:{attributes:{doi:p.doi,titles:[{title:p.title}],creators:[{name:'Lin, Chen'},{name:'Robin Kim'}]}}}
 })
 assert.equal(identify(p,['A study of learning. Chen Lin. Thesis Committee: Robin Kim'],record).authors,'Lin, Chen')
 assert.throws(()=>identify(p,['Another PDF'],record),/mismatch/)
})
test('download helper blocks insecure destinations and local service requests',async()=>{
 for(const url of ['http://example.org','https://127.0.0.1/','https://[::1]/','https://10.0.0.2/','https://example.org:8080/','https://a@127.0.0.1/'])
  await assert.rejects(download(url,signal),/required|non-public/)
})
const hits=[{id:1,page:4,text:'Retrieval improved recall in one experiment with 342 participants.',paperId:'a'}]
test('evidence anchors are literal, page-bound and reject false quantities',()=>{
 const obj={claim:'The study reported improved recall.',passage:1,anchor:'Retrieval improved recall in one experiment'}
 const note=patch=>evidenceNote(JSON.stringify({...obj,...patch}),hits)
 assert.equal(note({}).page,4)
 assert(!note({passage:5}));assert(!note({anchor:'Retrieval improved delayed recall in one experiment'}))
 assert(!note({claim:'There were 42 participants.'}))
 assert(checkParagraph('Unknown [22]',hits))
 assert(checkParagraph('No empirical study has tested this theory [1].',hits))
 assert(checkParagraph('Invented "score grew" [1]',hits))
 assert(checkParagraph('Gained 42% [1]',hits))
 assert.equal(checkParagraph('Studied 342 participants [1].',hits),'')
})
test('a repaired paragraph must pass a fresh source check',async()=>{
 const items=[...hits,{id:2,page:3,paperId:'b',text:'Tests show no benefit at a longer delay.'}]
 const res=await synthesize({topic:'Memory',items,skill:{},step:()=>{},profile:consumer({},'v8'),small:true,
 ask:async key=>({'draft':'All students improved [1].\n\nTests showed no benefit at a longer delay [2].','verify-0':'DROP','repair-0':'One experiment observed increased recall [1].','recheck-0':'PASS','verify-1':'PASS'})[key]})
 assert.equal(res.decisions[0].action,'corrected')
 assert(!res.answer.includes('All students'))
})
for(const preset of ['v8','v12','m16'])test('full pipeline from empty library with restart and cached generation · '+preset,async t=>{
 const data=temporary(t),folder=join(data,'trial'),policy=consumer({},preset)
 const vec=Buffer.from(new Float32Array(384).fill(.05).buffer).toString('base64')
 const body='Retrieval improved recall in one experiment under controlled conditions with a delayed assessment of learners. A longer follow-up would be necessary to determine its impact.'
 let downloads=0,generated=0
 const opt={data,folder,policy,signal,connection:{selection:'local',capacity:policy.context},encoder:async texts=>texts.map(()=>vec),
  searchOA:async q=>[1,2].map(id=>({title:'Recall study '+id,id:hash(String(id)),doi:'10.1234/'+id,query:q})),
  acquire:async(p,dir)=>{downloads++;const file=p.id+'.pdf';writeFileSync(join(dir,file),body);return {...p,file,sha256:hash(body),kind:'pdf',url:'https://doi.org/'+p.doi,pages:[body]}},
  generate:async({question:q})=>{
   generated++
   let answer='["retrieval practice","recall tests","long term memory"]'
   if(q.startsWith('Question:')&&q.includes('Choose up to'))answer='[0,1]'
   if(q.includes('Choose ONE passage'))answer=JSON.stringify({passage:1,anchor:'Retrieval improved recall in one experiment',claim:'Retrieval improved recall in this experiment.'})
   if(q.startsWith('Audit a single'))answer='PASS'
   if(q.includes('Write a critical'))answer='One study supports a recall advantage [1].\n\nA second study reports a similar effect [2].'
   if(q.startsWith('Check a review'))answer='PASS'
   return {answer,usage:{total_tokens:91,completion_tokens:21}}
  }}
 const job={topic:'Recall evidence',project:'demo',skill:{id:'review'}}
 const r=await fullText(job,opt)
 assert.equal(downloads,2);assert.equal(r.audit.cited,2);assert.equal(r.sources.items[0].page,1)
 assert.match(readFileSync(join(folder,'report.md'),'utf8'),/pdf#page=1/)
 const before=generated
 await fullText(job,opt)
 assert.equal(downloads,2);assert.equal(generated,before)
 await assert.rejects(fullText(job,{...opt,connection:{...opt.connection,selection:'other'}}))
 writeFileSync(join(folder,'papers',r.sources.items[0].file),'modified')
 await assert.rejects(fullText(job,opt),/changed/)
})
