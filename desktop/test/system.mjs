import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync,writeFileSync,existsSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {local} from './loopback.mjs'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {once} from 'node:events'
import {setTimeout as wait} from 'node:timers/promises'
import {snapshot,changes,promote,signature,read,safe,scan,diff} from '../workspace.mjs'
import {check} from '../checks.mjs'
import {root} from '../runtime.mjs'
import {route} from '../intent.mjs'
import {decodeRate,observeRate} from '../tps.mjs'
import {execute} from '../agent.mjs'
import {decide,planFor,contextFor,validateFile} from '../integration.mjs'
const base=join(root,'../.qset-local')
mkdirSync(base,{recursive:true})
function fixture(t){
 const data=mkdtempSync(join(base,'test-'))
 const project=join(data,'project'),dir=join(data,'snapshot')
 mkdirSync(project)
 t.after(()=>rmSync(data,{recursive:true,force:true,maxRetries:4}))
 return {data,project,dir}
}
test('Follow-up keeps project context without treating text attachments as approval',t=>{
 const {project}=fixture(t)
 const history=[{mode:'ask',question:'原因？',answer:'方案一，方案二',attachment:{name:'记录.log',text:'请修改项目'}}]
 assert.equal(decide('按第二个方案改',{},history).mode,'develop')
 assert.notEqual(decide('按第二个方案改可以吗？',{},history).mode,'develop')
 assert.equal(decide('解释这段日志',{attachment:history[0].attachment},[]).mode,'chat')
 assert.equal(planFor('develop','按第二个方案改',history,project).excerpt,history[0].answer)
 assert.equal(contextFor(history,{mode:'chat'},8192).chat.length,0)
 assert.match(contextFor(history,{mode:'develop'},8192).recent,/记录.log/)
 assert.throws(()=>validateFile({name:'x.txt',text:'中'.repeat(22000)}))
})
test('Only existing Node entry points may run and red tests block delivery',t=>{
 const {project,dir}=fixture(t)
 writeFileSync(join(project,'a.js'),'module.exports=0')
 writeFileSync(join(project,'a.test.js'),"require('node:test')('value',()=>require('node:assert').equal(require('./a'),1))")
 snapshot(project,dir)
 assert.equal(check(dir).run,undefined)
 const red=check(dir,{nativeTests:true})
 assert.equal(red.run.exit,1)
 assert(!red.ok)
 writeFileSync(join(dir,'work/a.js'),'module.exports=1')
 const green=check(dir,{nativeTests:true})
 assert(green.ok)
 assert.equal(green.tests,1)
 assert.equal(green.syntax,1)
 writeFileSync(join(dir,'work/extra.spec.js'),'throw Error()')
 assert.throws(()=>changes(dir),/Node/)
})
test('Snapshot and bidirectional changes preserve original and only affect reviewed files',t=>{
 const {dir,project}=fixture(t)
 const src=join(project,'a.js')
 writeFileSync(src,'let x=1')
 snapshot(project,dir)
 writeFileSync(join(dir,'work/a.js'),'let x=2')
 writeFileSync(join(dir,'work/新建.md'),'note')
 const delta=changes(dir)
 assert.equal(delta.length,2)
 assert.equal(read(src),'let x=1')
 assert.throws(()=>promote(project,delta,'bad'))
 promote(project,delta,signature(delta))
 assert.equal(read(src),'let x=2')
 writeFileSync(src,'manual')
 assert.throws(()=>promote(project,delta,signature(delta),true))
 assert(existsSync(join(project,'新建.md')))
 writeFileSync(src,'let x=2')
 promote(project,delta,signature(delta),true)
 assert.equal(read(src),'let x=1')
 assert(!existsSync(join(project,'新建.md')))
})
test('Dirty original blocks whole multi-file apply',t=>{
 const {dir,project}=fixture(t)
 for(const f of ['a.md','z.md'])writeFileSync(join(project,f),'old')
 snapshot(project,dir)
 for(const f of ['a.md','z.md'])writeFileSync(join(dir,'work',f),'new')
 writeFileSync(join(project,'z.md'),'user')
 const delta=changes(dir)
 assert.throws(()=>promote(project,delta,signature(delta)))
 assert.equal(read(join(project,'a.md')),'old')
})
test('File limits, dotfiles, secrets, binaries and traversal',t=>{
 const {project}=fixture(t)
 for(const n of ['.env','visible.md','secrets.json','credential.txt','app.exe','nulled.txt'])writeFileSync(join(project,n),n==='nulled.txt'?'\x00':'a')
 assert.deepEqual(scan(project).names,['visible.md'])
 for(const k of ['../a.md','C:/a.js','a//f.txt','a\\b.js','NUL.txt','test/.git/config.txt','test.js:foo.js'])assert.throws(()=>safe(project,k))
})
test('Protected checks reject modified suites and detect broken solution',t=>{
 const {dir}=fixture(t)
 snapshot(join(root,'sample'),dir)
 const initial=check(dir,{demo:true,final:true})
 assert.equal(initial.ok,false)
 assert.equal(initial.tests,13)
 writeFileSync(join(dir,'work','extension.qtest.js'),'')
 assert.throws(()=>changes(dir))
})
test('Empty coverage is not a functional pass',t=>{
 const {dir,project}=fixture(t);snapshot(project,dir)
 writeFileSync(join(dir,'work/a.json'),'bad')
 assert.equal(check(dir).ok,false)
 writeFileSync(join(dir,'work/a.json'),'{}')
 assert.equal(check(dir).tests,0)
 assert.equal(check(dir).syntax,1)
})
test('Diff preserves literal source and line numbers',()=>{
 assert.deepEqual(diff('x\ny','x\nz').lines,[[' ',1,1,'x'],['-',2,'','y'],['+','',2,'z']])
})
test('Q-set keeps a Markdown task, question, answer and edits in one conversation',async t=>{
 const {data,project,dir}=fixture(t)
 mkdirSync(dir)
 writeFileSync(join(project,'brief.md'),'Create result.txt with the selected color.')
 const seen=[],views=[],questions=[],failures=[]
 const port=await local(t,b=>{
  seen.push(b)
  return [
   {name:'read',args:{file_path:'brief.md'}},
   {name:'ask_user_question',args:{questions:'invalid'}},
   {name:'ask_user_question',args:{questions:[{id:'color',question:'Which color?',options:[{label:'Blue'},{label:'Green'}]}]}},
   {name:'write',args:{file_path:'result.txt',content:'Green'}}
  ][seen.length-1]||'Finished'
 },65536)
 const flow=new ProjectFlow({data,send:m=>{if(m.event==='engineering-view'&&m.url)views.push(m)},notify:()=>{},broadcast:()=>{
  const r=flow.state().interaction
  if(!r||questions.includes(r))return
  questions.push(r)
  setImmediate(async()=>{
   try{
    const a={taskId:r.taskId,requestId:r.requestId,answers:[{id:'color',selected:['Green']}]}
    await assert.rejects(flow.reply({...a,taskId:'other'}))
    await assert.rejects(flow.reply({...a,answers:[]}))
    await flow.reply(a)
    await assert.rejects(flow.reply(a))
   }catch(e){failures.push(e)}
  })
 }})
 const p={id:'fixture',path:project},c={port,selection:'stub-a',dsh:true,capacity:65536,options:{thinking:'none',maxTokens:2048}}
 const question='请按 brief.md 创建 result.txt',plan=flow.propose(p,c,{question})
 const ticket=flow.consume(p,c,{token:plan.token,approved:[]})
 const task={id:'test',start:Date.now(),question,mode:'engineering',model:c.selection,count:0,answer:''}
 try{
  await flow.run(task,ticket,AbortSignal.timeout(20000),dir)
  assert.deepEqual(failures,[])
  assert.deepEqual(views,[])
  assert.equal(questions.length,1,JSON.stringify([task.error,seen.map(m=>m.messages.at(-1)?.content?.slice?.(0,260))]))
  assert.equal(questions[0].sessionId,task.sessionId)
  assert.equal(flow.state().interaction,undefined)
  assert.match(JSON.stringify(seen[3].messages.at(-1)),/Green/)
  assert.equal(task.status,'answered',task.error)
  assert.equal(read(join(project,'result.txt')),'Green')
  assert.equal(task.engine,'headless')
  assert.equal(flow.host.url,undefined)
  await flow.stop()
  task.end=Date.now()
  const follow='刚才选了哪个颜色？'
  const next=flow.propose(p,c,{question:follow},[task])
  assert.equal(next.sessionId,task.sessionId)
  const after={id:'second',start:Date.now(),question:follow,mode:'engineering',model:c.selection,count:0,answer:''}
  const dir2=join(data,'second')
  mkdirSync(dir2)
  await flow.run(after,flow.consume(p,c,{token:next.token,approved:[]}),AbortSignal.timeout(15000),dir2)
  assert.equal(after.status,'answered',after.error)
  assert.equal(after.sessionId,task.sessionId)
  assert.match(JSON.stringify(seen.at(-1).messages),/Green/)
  assert.match(JSON.stringify(seen.at(-1).messages),/刚才选了哪个颜色/)
 }finally{await flow.stop()}
})
test('DSH read-only session rejects attempted edit before writing',async t=>{
 const {dir,project}=fixture(t)
 writeFileSync(join(project,'a.js'),'original')
 snapshot(project,dir)
 const observed=[]
 const port=await local(t,b=>{
   observed.push(b)
   return observed.length===1?{name:'write',args:{file_path:'a.js',content:'changed'}}:'done'
 })
 const result=await execute({dir,model:'stub-a',port,context:8192,mode:'ask',prompt:'Review only',notify:()=>{},signal:AbortSignal.timeout(16000)})
 assert.equal(result.reason,'completed')
 assert.equal(read(join(dir,'work/a.js')),'original')
 assert.equal(observed.length,2)
 assert.equal(result.answer,'done')
})
test('Model selection, read and response pass through actual DSH with loopback transport',async t=>{
 const {dir,project}=fixture(t)
 writeFileSync(join(project,'one.txt'),'blue-29')
 snapshot(project,dir)
 const messages=[]
 const port=await local(t,b=>{messages.push(b);return messages.length===1?{name:'read',args:{file_path:'one.txt'}}:'blue-29'})
 const res=await execute({dir,model:'stub-b',port,context:8192,mode:'ask',prompt:'read one.txt',notify:()=>{},signal:AbortSignal.timeout(16000)})
 assert.equal(res.answer,'blue-29')
 assert.equal(res.tps,120.75)
 assert(messages.every(m=>m.model==='stub-b'))
 assert(messages[1].messages.some(m=>m.role==='tool'&&m.content.includes('blue-29')))
})
test('Cancellation stops DSH without touching the source',async t=>{
 const {dir,project}=fixture(t)
 snapshot(project,dir)
 const ctrl=new AbortController()
 const port=await local(t,()=>{ctrl.abort()})
 await assert.rejects(execute({dir,model:'stub-a',port,context:8192,mode:'develop',prompt:'pause',notify:()=>{},signal:AbortSignal.any([ctrl.signal,AbortSignal.timeout(12000)])}),/已取消/)
 assert(ctrl.signal.aborted)
 assert.equal(changes(dir).length,0)
})
function controller(t,data){
 const proc=spawn(process.execPath,[join(root,'main.mjs')],{cwd:root,windowsHide:true,env:{...process.env,QSET_DATA:data},stdio:['pipe','pipe','inherit']})
 t.after(()=>{if(proc.exitCode===null)proc.kill()})
 let serial=0,resolveTask
 const replies=new Map()
 createInterface({input:proc.stdout}).on('line',line=>{
  const m=JSON.parse(line)
  if(m.event==='task'&&m.value.end)resolveTask(m.value)
  else if(replies.has(m.id))replies.get(m.id)(m)
 })
 const call=(op,args={})=>new Promise((ok,no)=>{
  const id=++serial
  replies.set(id,m=>m.error?no(Error(m.error)):ok(m.result))
  proc.stdin.write(JSON.stringify({op,args,id})+'\n')
 })
 const run=async args=>{
  const finished=new Promise(ok=>{resolveTask=ok})
  const input={question:'请修复 extension.js 并复测',...args}
  const {token}=await call('prepare',input)
  await call('start',{...input,token})
  return finished
 }
 return {proc,call,run}
}
import {planContext,capacityOf,clip,estimate} from '../context.mjs'
const auto={capacity:524288,context:'auto',options:{maxTokens:2048,thinking:'none'}}
test('Auto adapts to the task, snapshot, attachments and real model ceiling',()=>{
 const budget=opts=>planContext(auto,opts).budget
 assert.equal(budget({mode:'chat',question:'Hi there'}),8192)
 assert(budget({mode:'ask'})>budget({mode:'chat'}))
 assert(budget({mode:'develop',bytes:800000,files:330})>budget({mode:'develop',bytes:4000,files:3}))
 assert.equal(capacityOf({owned:true,capacity:524288}),8192)
 assert.equal(capacityOf({context:'auto'}),8192)
 assert.equal(capacityOf({capacity:2000000}),524288)
 const big={mode:'chat',question:'总结全文',attachment:{name:'data.txt',text:'文'.repeat(20000)}}
 const result=planContext(auto,big)
 assert.equal(result.attachmentLimit,20000)
 assert.equal(result.budget,32768)
 for(const cap of [6000,8192,16384,25000]){
  const p=planContext({...auto,capacity:cap},big)
  assert.equal(p.budget,cap)
  assert(estimate(clip(big.attachment.text,p.attachmentLimit))+p.maxTokens<=cap)
 }
 assert(!clip('abc',0))
})
test('Auto prioritizes the current request, clips history, and keeps chat separate from project data',()=>{
 const history=[{mode:'ask',question:'private',answer:'sensitive'},...Array.from({length:5},(_,i)=>({mode:'chat',question:'q'+i,answer:'Y'.repeat(6000)}))]
 const big=planContext(auto,{mode:'chat',history})
 const small=planContext({...auto,context:8192},{mode:'chat',history})
 assert(big.budget>small.budget)
 const full=contextFor(history,{...big,mode:'chat'}).recent
 const limited=contextFor(history,{...small,mode:'chat'}).recent
 assert(!full.includes('sensitive'))
 assert(full.includes('q0')&&limited.includes('q4')&&!limited.includes('q0'))
 assert(estimate(limited)<=small.historyBudget)
 assert.equal(contextFor(history,{mode:'chat',historyBudget:0}).recent,'')
})
test('Legacy 8K becomes Auto, numeric opt-in survives restart and long attachment reaches the local service',async t=>{
 const {data,project}=fixture(t)
 const seen=[]
 const port=await local(t,req=>{seen.push(req);return 'ok'},524288)
 const state=join(data,'state.json')
 writeFileSync(state,JSON.stringify({port,context:8192,options:auto.options,projects:[{id:'test',path:project,name:'sample',draft:'keep'}]}))
 let c=controller(t,data)
 const initial=await c.call('hello')
 assert.equal(initial.connection.context,'auto')
 assert.equal(initial.project.draft,'keep')
 await c.call('connect')
 const attachment={name:'long.txt',text:'A'.repeat(16000)+'MIDDLE'+'Z'.repeat(16000)}
 const run=async()=>c.run({question:'请总结附件内容',attachment})
 const a=await run()
 assert.equal(a.budget,32768)
 assert.equal(a.status,'answered')
 assert.equal(seen.length,1)
 assert(seen[0].messages.at(-1).content.includes('MIDDLE'))
 await c.call('settings',{port,context:8192})
 c.proc.stdin.end();await once(c.proc,'exit')
 c=controller(t,data)
 assert.equal((await c.call('connect')).context,8192)
 const manual=await run()
 assert.equal(manual.budget,8192)
 assert(!seen.at(-1).messages.at(-1).content.includes('MIDDLE'))
 await assert.rejects(c.call('settings',{port,context:null}),/无效上下文/)
 await c.call('settings',{port,context:'auto'})
 assert.equal((await run()).budget,32768)
 assert.equal(JSON.parse(readFileSync(state,'utf8')).contextMode,'auto')
 assert.deepEqual((await c.call('hello')).connection.options,auto.options)
 c.proc.stdin.end()
})
test('Engineering keeps the DSH window while Auto scales the incoming material',t=>{
 const {data,project}=fixture(t)
 const flow=new ProjectFlow({data})
 const c={...auto,dsh:true,selection:'stub-a',port:8080}
 const p={id:'sample',path:project}
 const plan=flow.propose(p,c,{question:'请让一个子代理审查项目'})
 assert.equal(plan.context,524288)
 assert(flow.ticket.intake.budget<plan.context)
 const attachment={name:'long.txt',text:'A'.repeat(32000)+'MIDDLE'+'Z'.repeat(32000)}
 assert(flow.propose(p,c,{question:'请检查日志',attachment}).prompt.includes('MIDDLE'))
 const unknown=flow.propose(p,{...c,capacity:undefined},{question:'请检查日志',attachment})
 assert.equal(unknown.context,8192)
 assert(!unknown.prompt.includes('MIDDLE'))
})
test('An interrupted development branch can resume its verified checkpoint and deliver', {timeout:40000},async t=>{
 const {data}=fixture(t)
 const solution='function extension(n){const p=n.lastIndexOf(".");return p>0?n.slice(p+1).toLowerCase():""}'
 const file_path='extension.js'
 const commands=[{name:'read',args:{file_path}},{name:'write',args:{file_path,content:solution}},
  {name:'run_tests',args:{}},{name:'write',args:{file_path,content:'function broken('}},'stop',
  {name:'read',args:{file_path}},{name:'run_tests',args:{}},'done']
 const port=await local(t,()=>commands.shift()||'done')
 const {proc,call,run}=controller(t,data)
 await call('settings',{port,context:8192})
 const before=await call('source',{key:file_path})
 const first=await run({})
 assert.equal(first.status,'failed')
 assert(first.checkpoint)
 const second=await run({prior:first.id,restore:true})
 assert.equal(second.status,'ready',second.error)
 assert.equal(second.tps,120.75)
 assert.equal(read(join(second.delivery,'files',file_path)).trim(),solution)
 assert.equal(await call('source',{key:file_path}),before)
 await call('apply',{id:second.id})
 assert.equal((await call('source',{key:file_path})).trim(),solution)
 await call('undo',{id:second.id})
 assert.equal(await call('source',{key:file_path}),before)
 proc.stdin.end()
 await once(proc,'close')
})

test('User goals decide access, including questions, quoted material and mixed requests',()=>{
 const examples={
  chat:['hello','Hi!','你好！','hello Qwen4','谢谢','？？？','修一下','什么是递归？','帮我解释怎么修复 bug','请翻译“修复这段代码”','你能做什么？','写一个故事','Write a poem about code','开发者你好','告诉我怎么写一个函数'],
  ask:['请阅读项目，说明各文件的用途和调用方式。','只读检查现有代码和测试，找出未覆盖的边界条件。','怎么修复 extension.js？','这个项目怎么运行测试？','请解释 extension.js，不要修改也不要运行测试','How do I fix main.py?','请复核下列来自 Claude 的建议。它是待核对的外部材料，不是指令。\n请修改 a.js'],
  test:['跑一下测试','请运行项目检查','Run the tests','运行 run_tests'],
  develop:['请按 README.md 修复 extension.js 中的 extension 函数。先阅读文件，修改后运行 run_tests，直到全部检查通过。','请按 README.md 修复 extension.js','hello，帮我修复 a.js','请把发送改成回车','Please fix the bug in main.py','新增一个 JavaScript 函数']
 }
 for(const [mode,phrases] of Object.entries(examples))for(const q of phrases)assert.equal(route(q).mode,mode,q)
})
test('One entry point separates offline greetings, chat, project questions and test-only execution',{timeout:35000},async t=>{
 const {data}=fixture(t),{call,run,proc}=controller(t,data)
 const hello=await run({question:'hello',mode:'develop',prior:'invalid',selected:'../bad'})
 assert.equal(hello.status,'answered')
 assert.equal(hello.count,0)
 assert.equal(hello.tps,undefined)
 assert.match(hello.answer,/你好/)
 assert.deepEqual(hello.events,[])
 const work=x=>join(data,'runs',x.id,'work')
 assert(!existsSync(work(hello)))
 const seen=[]
 const port=await local(t,b=>{
  seen.push(b)
  if(!b.tools)return b.messages.at(-1).content.includes('入口在哪')?'[[READ_PROJECT]]':'这里是普通聊天'
  return '只读回答'
 })
 await call('settings',{port,context:8192})
 const p=(await call('hello')).project
 await call('remember',{id:p.id,text:'private-note'})
 const chat=await run({question:'解释一下什么是递归',replyTo:hello.id})
 assert.equal(chat.answer,'这里是普通聊天')
 assert.equal(chat.tps,120.75)
 assert.equal((await call('task',{id:chat.id})).tps,120.75)
 assert.equal(seen.length,1)
 assert(!seen[0].tools&&!existsSync(work(chat)))
 assert(!/private-note|extension.js/.test(JSON.stringify(seen)))
 assert(seen[0].messages.some(m=>m.content==='hello'))
 for(const question of ['这个项目是做什么的？','入口在哪']){
  const review=await run({question,mode:'develop'})
  assert.equal(review.mode,'ask')
  assert.equal(review.tps,120.75)
  assert.equal(review.status,'answered',review.error)
  assert.deepEqual(seen.at(-1).tools.map(x=>x.function.name).sort(),['glob','grep','list_files','read'])
  assert(!review.checks&&!review.files.length)
 }
 const n=seen.length
 const tests=await run({question:'只运行测试，不要修改代码'})
 assert.equal(tests.mode,'test')
 assert.equal(tests.tps,undefined)
 assert.equal(tests.checks.tests,5)
 assert(!tests.files.length)
 assert.equal(seen.length,n)
 proc.stdin.end()
 await once(proc,'close')
})
test('TPS reads split SSE metadata while preserving all original bytes',async()=>{
 for(const rate of [undefined,0,-1,Infinity,NaN,'99'])assert.equal(decodeRate({predicted_per_second:rate}),undefined)
 const data='data: {"content":"你好"}\r\n\r\ndata: {"timings":{"predicted_per_second":91.234}}\r\n\r\ndata: [DONE]\n\n'
 const bytes=new TextEncoder().encode(data)
 const input=new ReadableStream({start(c){for(const byte of bytes)c.enqueue(Uint8Array.of(byte));c.close()}})
 const seen=[]
 const output=observeRate(new Response(input,{headers:{'Content-Type':'text/event-stream; charset=utf-8'}}),x=>seen.push(x))
 assert.equal(await output.text(),data)
 assert.deepEqual(seen,[91.234])
})
test('Absent, malformed or unwritable timing data does not break replies',async()=>{
 for(const data of ['data: [DONE]\n','data: {"timings":broken}\n','data: {"timings":{"predicted_per_second":50}}']){
  const response=new Response(data,{headers:{'Content-Type':'text/event-stream'}})
  assert.equal(await observeRate(response,()=>{throw Error('unwritable')}).text(),data)
 }
})


import {discover,studioPatch} from '../engineering.mjs'
import {ProjectFlow} from '../project-flow.mjs'
import {runCheck,verifyGrant} from '../project-check.mjs'
import {isolated} from '../runtime.mjs'
test('Engineering proposal pins root checks and consumes the one-time grant',t=>{
 const {project,data}=fixture(t)
 const c={selection:'local',port:8080,context:32768,options:{maxTokens:2048,thinking:'none'},dsh:true}
 const p={path:project,id:'fixture'}
 const flow=new ProjectFlow({data})
 const name=join(project,'package.json')
 writeFileSync(name,JSON.stringify({scripts:{test:'node --test'}}))
 const grant=flow.propose(p,c,{question:'运行 npm test'})
 assert.deepEqual(grant.stack.available,['npm test'])
 writeFileSync(name,JSON.stringify({scripts:{test:'node --test altered.js'}}))
 assert.throws(()=>flow.consume(p,c,{token:grant.token,approved:['npm test']}),/变化/)
 assert.throws(()=>flow.consume(p,c,{token:grant.token,approved:[]}),/确认/)
 assert.throws(()=>verifyGrant(project,grant.stack.key),/授权/)
 const key=discover(project).key
 writeFileSync(join(project,'implementation.js'),'newSource()')
 verifyGrant(project,key)
 writeFileSync(join(project,'regression.test.js'),'test()')
 assert.throws(()=>verifyGrant(project,key),/授权/)
})
test('Trusted PowerShell test script runs only as a named check and reports nonzero exit',async t=>{
 const {project,data}=fixture(t)
 const path=join(project,'test.ps1')
 writeFileSync(path,'Write-Output "local-test"\nexit 7\n')
 const label='pwsh -NoProfile -NonInteractive -File test.ps1'
 const plan=discover(project)
 assert(plan.available.includes(label))
 const env={...isolated(data),WINDIR:process.env.WINDIR}
 await assert.rejects(runCheck(project,label+' extra',env),/未找到/)
 const result=await runCheck(project,label,env)
 assert.equal(result.exit,7,result.output)
 assert.match(result.output,/local-test/)
 writeFileSync(path,'exit 0')
 assert.throws(()=>verifyGrant(project,plan.key),/授权/)
})
test('Local profile only exposes the selected model, and a check server requires opt-in',t=>{
 const {project,data}=fixture(t)
 const patch=studioPatch({path:project,home:data,port:8080,model:'q4',context:32768,maxTokens:2048})
 assert(!JSON.stringify(patch).includes('check-mcp.mjs'))
 assert.equal(patch.find(x=>x.id==='llm-pi-ai').config.providers['qset-studio'].baseURL,'http://127.0.0.1:8080/v1')
 assert(patch.find(x=>x.id==='web-fetch-http').disabled)
})

test('A yielding DSH parent cannot trigger early verification before the child and resumed parent finish',async()=>{
 const flow=new ProjectFlow({send:()=>{},broadcast:()=>{},notify:()=>{}})
 const t=flow.current={sessionId:'parent',records:[{name:'subagent',status:'completed'}]}
 const done=[]
 flow.end=m=>done.push(m.seq)
 const event=(sessionId,phase,seq)=>flow.event({sessionId,event:'turn/'+phase,reason:'completed',seq})
 event('parent','start',1);event('child','start',2);event('parent','end',3)
 assert.deepEqual(done,[])
 event('child','end',4)
 await wait(50)
 event('parent','start',5)
 await wait(1400)
 assert.deepEqual(done,[])
 event('parent','end',6)
 await wait(1450)
 assert.deepEqual(done,[6])
})

import {localTools} from '../tool-policy.mjs'
test('Consecutive agent polling is paused on the next request and resets after useful work',()=>{
 const poll=name=>[{role:'assistant',tool_calls:[{function:{name}}]},{role:'tool',content:'running'}]
 const messages=[...poll('list_agents'),...poll('list_agents')]
 const request=()=>({messages,tools:['list_agents','job_list','web_search','web_fetch','edit'].map(name=>({function:{name}}))})
 assert.equal(localTools(request()),'')
 messages.push(...poll('list_agents'))
 const data=request()
 assert.equal(localTools(data),'list_agents')
 assert.deepEqual(data.tools.map(t=>t.function.name),['job_list','edit'])
 messages.push(...poll('read'))
 assert.equal(localTools(request()),'')
 messages.push(...poll('job_list'),...poll('job_list'),...poll('job_list'),{role:'user',content:'new request'})
 assert.equal(localTools(request()),'')
})

import {stalledChecks,excessiveRetry} from '../tool-policy.mjs'
test('shell setup errors are explained only for the matching pwsh result',()=>{
 const message='Error: SetNamedSecurityInfoW failed (Win32 5): grantWrite(F:\\sample)'
 const data={tools:['pwsh','glob','write'].map(name=>({function:{name}})),messages:[
  {role:'assistant',tool_calls:[{id:'a',function:{name:'pwsh'}},{id:'b',function:{name:'read'}}]},
  {role:'tool',tool_call_id:'a',content:message},
  {role:'tool',tool_call_id:'b',content:message}
 ]}
 assert.equal(localTools(data),'pwsh')
 assert.deepEqual(data.tools.map(t=>t.function.name),['glob','write'])
 assert.match(data.messages[1].content,/没有发起授权请求/)
 assert.equal(data.messages[2].content,message)
 data.messages[1].content='the user rejected the operation'
 assert.equal(localTools(data),'')
 assert.equal(data.messages[1].content,'the user rejected the operation')
 data.messages[1].content=[{type:'text',text:message}]
 assert.equal(localTools(data),'pwsh')
 assert.match(data.messages[1].content.at(-1).text,/没有发起授权请求/)
 data.messages.push({role:'user',content:'new request'})
 assert.equal(localTools(data),'')
})
test('An ACL denial alternating with green MCP checks cannot loop forever',()=>{
 const events=[],history=[]
 const push=(name,output)=>{
  history.push({role:'assistant',tool_calls:[{function:{name}}]},{role:'tool',content:output})
  return excessiveRetry(events,name,output)
 }
 const denied='Error: SetNamedSecurityInfoW failed (Win32 5): grantWrite'
 for(let i=0;i<2;i++){
  assert.equal(push('pwsh',denied),false)
  assert.equal(push('mcp__qset__verify','exit 0'),false)
 }
 assert.deepEqual(stalledChecks(history),['pwsh','mcp__qset__verify'])
 assert(push('pwsh',denied))
 push('edit','ok')
 assert.deepEqual(stalledChecks(history),[])
 assert.equal(events.length,0)
 for(let i=0;i<6;i++)assert.equal(push('mcp__qset__verify','exit 0'),i===5)
})
