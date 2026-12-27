import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,writeFileSync,rmSync,mkdirSync,existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {ResearchDesk,nextDaily} from '../research-desk.mjs'
import {screen,plugin,conduct,audit,builtins,verifyComparisons} from '../research.mjs'
import {consumer,limitPolicy} from '../consumer.mjs'
import {fit} from '../fit.mjs'
import {hybrid,encoderReady} from '../hybrid-rag.mjs'
import {collection,retrieve} from '../scholar.mjs'
import {portable} from '../portable.mjs'

const folder=t=>{
 const base=resolve(import.meta.dirname,'../../.qset-local')
 mkdirSync(base,{recursive:true})
 const path=mkdtempSync(join(base,'unit14-'))
 t.after(()=>rmSync(path,{recursive:true,force:true,maxRetries:5}))
 return path
}
const GiB=2**30
const mac={platform:'darwin',arch:'arm64',threads:8,gpuFree:0,gpuTotal:0,ramFree:11*GiB,ramTotal:16*GiB}
const paper=(id,text)=>({id,title:'Source '+id,pages:[text],kind:'abstract',year:2024})
const docs=[paper('a','Photovoltaic cells convert sunlight into electricity.'),paper('b','Blue whales communicate under the sea.'),paper('c','Cars rely on highways and road networks.')]
const service=()=>({selection:'test-model',port:8080,capacity:8192})
const mock=async()=>({log:['ok'],meter:{tokens:8}})
const add=(desk,a={})=>desk.act('p',{topic:'abstracts',action:'add',online:true,...a}).jobs[0]
test('consumer GPU presets cap threads and context independently of current VRAM usage',()=>{
 for(const size of [8,10,12]){
  const hw={threads:32,gpuTotal:size*GiB,gpuFree:size*GiB,ramFree:32*GiB,ramTotal:48*GiB}
  const limits=consumer({...hw,gpuFree:256})
  assert.equal(limits.context,size===8?4096:8192)
  const plan=fit(4*GiB,hw)
  assert.equal(plan.mode,'gpu');assert(plan.context<=limits.context);assert(plan.threads<=6)
  assert.equal(limits.parallel,1)
 }
 assert.equal(limitPolicy(consumer({},'v12'),3072).context,3072)
})
test('Apple unified memory is never pooled with VRAM and reserves OS headroom',()=>{
 assert.equal(consumer(mac).id,'m16')
 assert.equal(fit(Math.floor(4.9*GiB),mac).context,4096)
 assert.equal(fit(5*GiB,mac).mode,'metal')
 assert.equal(fit(7*GiB,{...mac,gpuFree:16*GiB}).mode,'insufficient')
 assert.equal(fit(9*GiB,{...mac,ramFree:16*GiB}).mode,'insufficient')
})
test('real semantic search beats lexical on Chinese-to-English and paraphrase; warm cache reuse', {skip:!encoderReady()},async t=>{
 const opts={folder:folder(t),policy:consumer(mac)}
 for(const [i,q] of ['太阳能发电技术','marine mammal acoustics','机动车道路交通'].entries()){
  const task={question:q}
  assert.equal(retrieve(docs,task,1500).items.length,0)
  const r=await hybrid(docs,task,1500,opts)
  assert.equal(r.retrieval.method,'BM25 + MiniLM · RRF',r.retrieval.reason)
  assert.equal(r.items[0].paperId,docs[i].id)
  assert.equal(r.items[0].rank.vec,1)
  assert.equal(r.retrieval.cacheHits,i===0?0:3)
 }
 const edit=await hybrid([paper('a','Birds fly'),docs[1]],{question:'Blue whales'},1700,opts)
 assert.equal(edit.retrieval.computed,1)
 assert.equal(edit.items[0].rank.lex,1);assert.equal(edit.items[0].rank.vec,1)
 assert.equal(Object.keys(JSON.parse(readFileSync(join(opts.folder,'vectors-v1.json'))).entries).length,2)
 const unrelated=await hybrid(docs,{question:'unrelated dentistry'},2000,opts)
 assert.equal(unrelated.items.length,0)
})
test('visible fallback for encoder failure, cancellation does not silently downgrade',async t=>{
 const opts={folder:folder(t),encoder:async()=>{throw Error('absent')}}
 const result=await hybrid(docs,{question:'electricity'},1800,opts)
 assert.equal(result.retrieval.reason,'absent');assert.equal(result.items[0].paperId,'a')
 await assert.rejects(()=>hybrid(docs,{question:'electricity'},1800,{...opts,signal:AbortSignal.abort()}))
})
test('deduplication and filters prioritize a retraction across duplicate sources',()=>{
 const result=screen([docs,[{...docs[0],id:'retracted',retracted:true},docs[1]]],{exclude:'source c'})
 assert.deepEqual(result.papers.map(p=>p.id),['b']);assert.equal(result.duplicates,1)
})
test('citation audit checks truncation, invented numbers and nonexistent references',()=>{
 const r=audit('An invented estimate of 731% [77]',{items:[{id:1,text:'5%',name:'A',year:2009}],matched:1},{truncated:true})
 assert(r.notes.some(t=>t.includes('731')));assert(r.notes.some(t=>t.includes('77')));assert(r.notes.some(t=>t.includes('截断')))
})
test('LaTeX percentages and grouped numbers match but partial numbers do not',()=>{
 const s={items:[{id:1,paperId:'one',text:'$80.1 \\%$ of 1,499 and 1200%'}],matched:1}
 const check=n=>audit(n+' [1]',s,{brief:true}).notes.some(x=>x.includes('未找到数值'))
 assert.equal(check('80.1% of 1499'),false)
 assert.equal(check('200%'),true)
 assert.equal(check('80.2%'),true)
})
test('comparison check uses only cited snippets and accepts markdown verdicts',async()=>{
 const s={items:[{id:1,text:'Faster train beat slower train.'},{id:2,text:'unrelated'}]}
 const verdict=await verifyComparisons('Trains outperform planes [1].',s,async(prompt,n,mode)=>{
  assert.equal(mode,'contrast')
  assert(!prompt.includes('unrelated'))
  return '**ISSUE** — both are trains [1].'
 },4096)
 assert.match(verdict.issue,/both are trains/)
 const accepted=await verifyComparisons('Train A is faster and better [1].',s,async()=>'**OK**\n\nBoth are trains.',4096)
 assert.deepEqual(accepted,{checked:1})
 assert.equal(await verifyComparisons('A train [1].',s,()=>assert.fail(),4096),undefined)
})
test('mismatched comparisons are removed by a local retry before any external review',async t=>{
 const data=folder(t),project='qa'
 let drafts=0,checks=0
 const result=await conduct({topic:'electricity',kind:'research',project,skill:builtins[0],advisor:'codex'},{
  data,folder:join(data,'work'),policy:consumer(mac),signal:new AbortController().signal,connection:service(),semantic:false,
  search:async()=>({records:[docs[0],paper('extra','The grid carries electricity to users.')],errors:[]}),
  generate:async({mode,question})=>{
   if(mode==='chat')return {answer:'["electricity","electricity production"]'}
   if(mode==='contrast'){checks++;return {answer:'**ISSUE** solar and wind were never compared'}}
   if(++drafts===1)return {answer:'Solar power is better than wind according to these two studies [1] [2].'}
   assert.match(question,/solar and wind were never compared/)
   return {answer:'Solar cells generate electricity [1]. Grid connections deliver electricity to users [2].'}
  },review:async()=>assert.fail()})
 assert.equal(checks,1);assert.equal(drafts,2)
 assert(!result.answer.includes('wind'));assert.deepEqual(result.audit.notes,[])
})
test('isolated false example is removed without regenerating the supported findings',async t=>{
 const data=folder(t),project='qa'
 const base='Two sources discuss electricity generation and the use of solar energy [1] [2].'
 const result=await conduct({topic:'electricity',kind:'research',project,skill:builtins[0]},{
  data,folder:join(data,'work'),policy:consumer(mac),signal:new AbortController().signal,connection:service(),semantic:false,
  search:async()=>({records:[docs[0],paper('extra','Solar energy for electricity generation.')],errors:[]}),
  generate:async({mode,question})=>{
   if(mode==='chat')return {answer:'["electricity","solar generation"]'}
   if(mode==='verify'){
    assert(!question.includes('[2]'))
    return {answer:'ISSUE comparison within the same group'}
   }
   return {answer:base+'\n\nSolar power is better than wind (e.g., panel A beating panel B [1]).'}
  }})
 assert.equal(result.answer,base);assert.equal(result.meter.calls,3)
 assert.deepEqual(result.audit.notes,[])
})
test('offline CPU indexing can bypass a job waiting for a chat model',async t=>{
 const d=new ResearchDesk({data:folder(t),connection:()=>null,runner:async job=>{assert.equal(job.kind,'index');return mock()}})
 const waiting=add(d),index=add(d,{kind:'index',online:false})
 await d.tick()
 assert.equal(waiting.status,'waiting')
 assert.equal(index.status,'done')
})
test('skills install, disable, uninstall, isolated project and rejection of executable hooks',t=>{
 const d=new ResearchDesk({data:folder(t),connection:service})
 const manifest={id:'method-table',name:'table',format:'write as table',provider:'Crossref'}
 assert.throws(()=>plugin({...manifest,command:'cmd'}))
 assert.throws(()=>plugin({...manifest,provider:'https://example.com'}))
 d.act('p',{action:'install',manifest})
 assert(!d.list('other').skills.find(s=>s.id===manifest.id))
 const j=add(d,{skill:manifest.id})
 assert.equal(j.skill.format,manifest.format)
 d.act('p',{action:'toggle',id:manifest.id})
 assert.equal(j.status,'paused')
 assert.throws(()=>add(d,{skill:manifest.id}))
 d.act('p',{action:'uninstall',id:manifest.id})
 assert.throws(()=>d.act('p',{action:'resume',id:j.id}))
})
test('one job at a time, explicit online approval, no work without idle connected model',async t=>{
 let count=0,available=false,connected=false
 const d=new ResearchDesk({data:folder(t),connection:()=>connected?service():{},available:()=>available,runner:async()=>{count++;return mock()}})
 assert.throws(()=>add(d,{online:false}));assert.throws(()=>add(d,{advisor:'codex'}))
 add(d);add(d,{kind:'chat',online:false,skill:'plain'})
 await d.tick();available=true;await d.tick();assert.equal(count,0)
 connected=true;await Promise.all([d.tick(),d.tick()]);assert.equal(count,1)
 await d.tick();assert.equal(count,2)
})
test('daily timing survives restart, late jobs defer, pause and cancel persist',async t=>{
 let now=+new Date(2026,11,27,18,0)
 const options={data:folder(t),connection:service,now:()=>now,runner:mock}
 let d=new ResearchDesk(options)
 const j=add(d,{daily:'22:00'})
 const next=nextDaily(now,'22:00')
 assert.equal(j.due,next)
 await d.tick();assert.equal(j.status,'waiting')
 d=new ResearchDesk(options);now=next;await d.tick()
 assert.equal(d.list('p').jobs[1].status,'done')
 const pending=d.list('p').jobs[0]
 assert.equal(pending.due,nextDaily(next,'22:00'))
 now=pending.due+2*3600000;await d.tick()
 assert(pending.due>now)
 d.act('p',{action:'cancel',id:pending.id});assert.equal(pending.daily,null)
 const once=add(d,{due:now+60000});now+=7300000;await d.tick()
 assert.equal(once.status,'paused')
 d.act('p',{action:'resume',id:once.id});await d.tick();assert.equal(once.status,'done')
})
test('active pause aborts work, interrupted tasks need an explicit resume',async t=>{
 const data=folder(t)
 const d=new ResearchDesk({data,connection:service,runner:(_,ctx)=>new Promise((_,reject)=>ctx.signal.addEventListener('abort',()=>reject(Error('stopped'))))})
 const j=add(d);const work=d.tick()
 assert(d.busy);assert.equal(j.status,'running')
 const crash=JSON.parse(readFileSync(d.file))
 d.act('p',{action:'pause',id:j.id});await work
 assert(!d.busy);assert.equal(j.status,'paused')
 writeFileSync(d.file,JSON.stringify(crash))
 const recovered=new ResearchDesk({data,connection:service})
 assert.equal(recovered.list('p').jobs[0].status,'paused')
})
test('review ledger persists across restart, blocks repeats, private tasks and oversized input',async t=>{
 let count=0
 const options={data:folder(t),connection:service,experts:{ask:async a=>{count++;assert(a.approved);return {answer:'review',usage:{input_tokens:9}}}}}
 let d=new ResearchDesk(options)
 const a=add(d,{advisor:'codex',authorize:true}),signal=new AbortController().signal
 assert((await d.review(a,'x'.repeat(6001),signal)).reason)
 assert((await d.review({...a,kind:'library'},'x',signal)).reason)
 assert.equal((await d.review(a,'public',signal)).answer,'review')
 d=new ResearchDesk(options)
 assert((await d.review(a,'public',signal)).reason)
 const b=add(d,{advisor:'claude',authorize:true})
 assert((await d.review(b,'public',signal)).reason)
 assert.equal(count,1);assert.equal(d.list('p').used,1)
})
test('autonomous research resumes without replaying completed searches, retries citations, invokes mock advisor once',async t=>{
 const data=folder(t),job={project:'p',kind:'research',topic:'electricity',id:'trial',skill:builtins[0],advisor:'codex'}
 let searches=0,reviewed=0,asks=0
 const opts={data,folder:join(data,'out'),connection:service(),policy:consumer(mac),signal:new AbortController().signal,semantic:false,
 generate:async({mode})=>{asks++;return {answer:mode==='chat'?'["electricity generation","solar electricity"]':'unreferenced answer',usage:{total_tokens:20}}},
 search:async()=>{searches++;if(searches===2)throw Error('simulate interruption');return {records:[docs[0]],errors:[]}},
 review:async()=>{reviewed++;return {kind:'codex',answer:'reviewed'}}}
 await assert.rejects(()=>conduct(job,opts),/simulate/)
 const report=await conduct(job,opts)
 assert.equal(report.review.answer,'reviewed');assert.equal(reviewed,1);assert.equal(asks,3)
 assert.equal(searches,report.queries.length+1);assert.equal(report.meter.tokens,60)
 assert.equal(collection(data,'p').read().length,1)
 assert(existsSync(join(opts.folder,'report.md')))
 await conduct(job,opts);assert.equal(reviewed,1)
})
test('successful local citation repair avoids escalation; empty library never fabricates',async t=>{
 const data=folder(t),job={project:'p',topic:'electricity',kind:'library',skill:builtins[0]}
 let calls=0
 const opts={data,folder:join(data,'report'),connection:service(),policy:consumer(mac),signal:new AbortController().signal,semantic:false,
 generate:async()=>({answer:++calls===1?'missing citation':'Photovoltaic cells convert sunlight into electricity under suitable conditions [1].'}),review:async()=>assert.fail()}
 const a=await conduct(job,opts);assert.equal(calls,0);assert.equal(a.sources.items.length,0)
 collection(data,'p').add(docs)
 const b=await conduct(job,opts);assert.equal(calls,2);assert.equal(b.audit.cited,1)
})
test('portable surface binds loopback, rejects anonymous writes, external origins and cloud escalation',async t=>{
 const app=await portable({data:folder(t),hw:mac,port:1})
 try{
  const url=new URL(app.link),headers={origin:url.origin,'x-ho2':url.hash.slice(1),'content-type':'application/json'}
  const post=(h,p={})=>fetch(url.origin+'/action',{method:'POST',headers:h,body:JSON.stringify({action:'list',...p})})
  assert.equal((await post({})).status,403)
  assert.equal((await post({...headers,origin:'https://example.org'})).status,403)
  assert.equal((await post(headers,{advisor:'codex'})).status,400)
  assert.equal((await (await post(headers)).json()).result.policy.id,'m16')
  assert.equal((await fetch(url.origin+'/../main.mjs')).status,403)
 }finally{await app.stop()}
})

test('complete index runs in bounded batches, resumes from disk without a model and reuses unchanged vectors',async t=>{
 const data=folder(t),lib=collection(data,'p')
 lib.add(docs)
 let calls=0
 const vector=Buffer.from(new Float32Array(384).fill(.01).buffer).toString('base64')
 const runner=(job,ctx)=>conduct(job,{...ctx,policy:{...ctx.policy,indexBatch:2},encoder:async texts=>{
  assert(texts.length<=2);calls++
  if(calls===2)throw Error('test interruption')
  return texts.map(()=>vector)
 }})
 const d=new ResearchDesk({data,connection:()=>({}),runner})
 const j=add(d,{kind:'index',online:false})
 await d.tick();assert.equal(j.status,'failed')
 d.act('p',{action:'resume',id:j.id});await d.tick()
 assert.equal(j.status,'done')
 assert.equal(d.act('p',{action:'report',id:j.id}).index.cacheHits,2)
 const k=add(d,{kind:'index',online:false});await d.tick()
 assert.equal(d.act('p',{action:'report',id:k.id}).index.computed,0)
 assert.equal(calls,3)
})
test('12 GB research plan respects actual endpoint capacity and plugin provider, retains local-only behavior',async t=>{
 const data=folder(t),skill=plugin({id:'meta-test',name:'Meta',format:'summarize',expand:'systematic review',provider:'OpenAlex'})
 let sent=[],limits=[]
 const r=await conduct({topic:'electricity',kind:'research',project:'p',skill},{data,folder:join(data,'trial'),policy:consumer({},'v12'),connection:{...service(),capacity:4096},signal:new AbortController().signal,semantic:false,
 search:async a=>{sent.push(a);return {records:docs.slice(0,1),errors:[]}},
 generate:async a=>{limits.push(a.maxTokens);return {answer:a.mode==='chat'?'["electricity","power"]':'Photovoltaic cells convert light to electricity according to the available observation [1].'}},review:async()=>assert.fail()})
 assert.equal(r.profile.context,4096);assert(limits.every(x=>x<=820))
 assert(sent.every(x=>x.provider==='OpenAlex'));assert.match(sent[1].q,/systematic review/)
})
