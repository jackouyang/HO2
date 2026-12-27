import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {once} from 'node:events'
import {root} from '../runtime.mjs'
import {local} from './loopback.mjs'
import {findPapers,collection,importPaper,splitPaper,retrieve} from '../scholar.mjs'
import {choice,checkSources,sources,branch,updateShelf} from '../workbench.mjs'
import {Advisors,invocation,parseAnswer} from '../advisors.mjs'
import {recommend} from '../recommend.mjs'
function setup(t){
 const parent=join(root,'../.qset-local')
 mkdirSync(parent,{recursive:true})
 const dir=mkdtempSync(join(parent,'workbench-test-'))
 t.after(()=>rmSync(dir,{force:true,recursive:true,maxRetries:5}))
 return dir
}
const doc=(name,text)=>importPaper({name,base64:Buffer.from(text).toString('base64')})
test('Explicit modes reject escalation, input text alone cannot elevate shelf entries',()=>{
 assert.throws(()=>choice({workspaceMode:'run'}))
 assert.throws(()=>choice({workspaceMode:'plan',prior:'x'}))
 assert.throws(()=>choice({workspaceMode:'scholar',selected:'x'}))
 const x=updateShelf([],{action:'add',workspaceMode:'chat',text:'  open calculator ',approved:true})
 assert.equal(x[0].text,'open calculator')
 assert(!x[0].approved)
 assert.equal(updateShelf(x,{id:x[0].id,action:'remove'}).length,0)
 const copy=branch([{id:'old',project:'x',answer:'A',status:'applied',mode:'develop',files:[{}],sessionId:'old'}, {id:'last',status:'answered',answer:'B',project:'x'}])
 assert.equal(copy[1].replyTo,copy[0].id)
 assert(!copy[0].sessionId&&!copy[0].files.length&&copy[0].mode==='chat')
})
test('Project search scopes explicit attachments and @ files; never traverses the parent',t=>{
 const dir=setup(t)
 writeFileSync(join(dir,'a.md'),'摘要\n地球气候研究')
 writeFileSync(join(dir,'b.md'),'气候研究')
 writeFileSync(join(dir,'secret.md'),'气候研究')
 assert.equal(sources(dir,{question:'气候'},300).items.length,2)
 assert.equal(sources(dir,{question:'@a.md 气候'},300).items[0].line,2)
 assert.deepEqual(sources(dir,{question:'气候',attachment:{name:'z.txt',text:'气候'}},300).items.map(x=>x.name),['z.txt'])
 assert.throws(()=>sources(dir,{question:'@../a.md'},300))
})
test('Search merges DOIs, preserves retraction, handles provider failure, query only',async()=>{
 const get=async url=>{
  assert(!url.href.includes('PRIVATE'))
  if(url.hostname==='api.openalex.org')return Response.json({results:[{id:'https://openalex.org/W1',title:'A',publication_year:2022,is_retracted:true,doi:'https://doi.org/10.1234/a',abstract_inverted_index:{test:[1],example:[0]}}]})
  if(url.hostname==='api.crossref.org')return Response.json({message:{items:[{title:['A'],issued:{'date-parts':[[2022]]},DOI:'10.1234/A',abstract:'<jats:p>Small</jats:p>'}]}})
  return new Response('busy',{status:429})
 }
 const r=await findPapers({q:'q & x',provider:'all',from:2020,profile:'PRIVATE'},get)
 assert.equal(r.records.length,1)
 assert.equal(r.records[0].pages[0],'example test')
 assert.equal(r.records[0].retracted,true)
 assert.match(r.errors[0],/429/)
 assert.equal(retrieve(r.records,{question:'example'},500).items.length,0)
 await assert.rejects(()=>findPapers({provider:'__proto__',q:'bad'},get))
})
test('Persisted lexical RAG handles English, Chinese, page citations, no-evidence and per-project isolation',async t=>{
 const data=setup(t),lib=collection(data,'a')
 const a=await doc('notes.md','retrieval model 每日气温 '+('z '.repeat(1100))+'last appendix')
 a.pages.push('Only here: uniqueclaim.')
 a.kind='pdf'
 const b=await doc('notes2.txt','第二份气温资料')
 assert(splitPaper(a).length>2)
 assert.equal(lib.add([a,b]),2)
 assert.equal(lib.add([a]),0)
 assert.equal(collection(data,'b').read().length,0)
 const rows=collection(data,'a').read()
 const s=retrieve(rows,{question:'uniqueclaim'},1000)
 assert.equal(s.items.length,1);assert.match(s.items[0].location,/第 2 页/)
 assert.equal(retrieve(rows,{question:'气温'},512).matched,2)
 assert.equal(retrieve(rows,{question:'nothing'},512).items.length,0)
 assert.equal(retrieve(rows,{question:'x',digestAll:true,paperIds:[a.id,b.id]},1000).matched,2)
 assert.throws(()=>retrieve(rows,{question:'x',paperIds:['missing']},500))
 assert.match(checkSources({answer:'[9]',sources:s}),/9/)
 assert.equal(checkSources({answer:'[1]',sources:s}),'')
 assert.match(readFileSync(lib.export(),'utf8'),/notes2.txt/)
 lib.remove(a.id);assert.equal(lib.read().length,1)
 await assert.rejects(()=>doc('unknown.bin','text'))
 await assert.rejects(()=>doc('fake.pdf','not real'))
})
test('Hardware plan distinguishes occupied and idle GPU, community category and disk constraints',()=>{
 const hw={gpuFree:500*1024**2,gpuTotal:24*1024**3,ramFree:45*1024**3,ramTotal:96*1024**3,threads:32}
 const a=recommend(hw,10*1024**3)
 assert(a.some(x=>x.community&&x.disk))
 assert(a.some(x=>!x.disk))
 assert.equal(a[0].now.mode,'cpu');assert.equal(a[0].idle.mode,'gpu')
 assert.equal(recommend({...hw,gpuTotal:0,gpuFree:0,ramTotal:4*1024**3,ramFree:2*1024**3}).length,0)
})
test('Advisor invocation checks consent, suppresses tools and parses only completed answers',async t=>{
 const a=new Advisors(setup(t))
 await assert.rejects(()=>a.ask({kind:'codex',text:'test'}))
 assert(invocation('codex').includes('read-only'))
 assert(invocation('claude').includes('--strict-mcp-config'))
 assert(!a.claudeLogin({loggedIn:true,authMethod:'apiKey',apiProvider:'firstParty'}))
 assert.equal(parseAnswer('claude','{"result":"ok"}').answer,'ok')
 assert.equal(parseAnswer('codex','{"type":"item.completed","item":{"type":"agent_message","text":"ok"}}\n{"type":"turn.completed"}').answer,'ok')
 assert.throws(()=>parseAnswer('codex','{"type":"error"}'))
})
test('PDF import extracts real text and retains page provenance',async()=>{
 let pdf='%PDF-1.4\n'
 const stream='BT /F1 12 Tf 24 700 Td (Retrieval evidence test) Tj ET'
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream']
 let table='xref\n0 6\n0000000000 65535 f \n'
 objects.forEach((o,i)=>{table+=String(pdf.length).padStart(10,'0')+' 00000 n \n';pdf+=(i+1)+' 0 obj\n'+o+'\nendobj\n'})
 pdf+=table+'trailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n'+pdf.length+'\n%%EOF'
 const paper=await doc('test.pdf',pdf)
 assert.match(paper.pages[0],/Retrieval evidence test/)
 assert.match(retrieve([paper],{question:'evidence'},500).items[0].location,/第 1 页/)
})
test('Real host routing, offline search, no write for plan, local RAG, branch restart',async t=>{
 const data=setup(t),project=join(data,'docs'),requests=[]
 mkdirSync(project);writeFileSync(join(project,'plan.md'),'Project timeline ABC')
 const port=await local(t,r=>{requests.push(r);return 'Seen [1]'},8192)
 writeFileSync(join(data,'state.json'),JSON.stringify({port,autoLoad:false,projects:[{id:'qa',path:project,name:'QA'}]}))
 async function host(){
  const proc=spawn(process.execPath,[join(root,'main.mjs')],{windowsHide:true,env:{...process.env,QSET_DATA:data},stdio:['pipe','pipe','inherit']})
  let next=0,finish
  const replies=new Map()
  createInterface({input:proc.stdout}).on('line',line=>{
   const m=JSON.parse(line)
   if(m.event==='task'&&m.value.end)finish(m.value)
   if(replies.has(m.id))replies.get(m.id)(m)
  })
  const call=(op,args={})=>new Promise((ok,no)=>{
   const id=++next;replies.set(id,m=>m.error?no(Error(m.error)):ok(m.result))
   proc.stdin.write(JSON.stringify({id,op,args})+'\n')
  })
  const run=async(workspaceMode,question,opts={})=>{
   const args={workspaceMode,question,project:'qa',...opts}
   const done=new Promise(ok=>finish=ok)
   await call('prepare',args);await call('start',args);return done
  }
  return {call,run,close:async()=>{proc.stdin.end();if(proc.exitCode===null)await once(proc,'exit')}}
 }
 let h=await host()
 try{
  const x=await h.run('search','timeline')
  assert.equal(x.sources.items.length,1);assert.equal(requests.length,0)
  await h.call('connect')
  const y=await h.run('plan','implement a new FPS game @plan.md',{replyTo:x.id})
  assert.equal(y.status,'answered')
  assert.equal(requests.length,1);assert(!requests[0].tools)
  assert(requests[0].messages.at(-1).content.includes('ABC'))
  const id=await h.call('branch',{id:y.id})
  await h.call('shelf',{project:'qa',action:'add',text:'later'})
  await h.close();h=await host()
  const turns=(await h.call('thread',{id})).turns
  assert.equal(turns.length,2);assert.equal(turns[1].branchOf,y.id)
  assert.equal((await h.call('shelf',{project:'qa'}))[0].text,'later')
  await h.call('literature',{project:'qa',action:'import',name:'notes.txt',base64:Buffer.from('zeta paper').toString('base64')})
  await h.call('connect')
  const z=await h.run('scholar','zeta',{replyTo:id})
  assert.equal(z.status,'answered');assert.equal(requests.length,2)
  assert(!JSON.stringify(requests[1]).includes('ABC'))
  assert.equal((await h.run('scholar','unmatchedstuff')).sources.items.length,0);assert.equal(requests.length,2)
  await assert.rejects(()=>h.call('literature',{project:'other',action:'list'}))
 }finally{await h.close()}
})
