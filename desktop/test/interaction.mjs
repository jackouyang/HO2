import {test} from 'node:test'
import assert from 'node:assert/strict'
import {interactions} from '../interaction.mjs'
import {contract,fromBrief} from '../harness.mjs'
import {ProjectFlow} from '../project-flow.mjs'
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {root} from '../runtime.mjs'

function fixture(){
 const hooks={},events=[],sessionId='one',callId='call'
 const ctx={on:(name,fn)=>{hooks[name]=fn}}
 const calls=new Map([[callId,{sessionId,name:'write',args:'{"file_path":"sample.txt"}'}]])
 const bridge=interactions(ctx,e=>events.push(e),new Set([sessionId]),calls)
 const req={agent:{session:{id:sessionId}},toolName:'write',callId}
 return {bridge,events,req,ask:hooks['user-questions/request'],approve:hooks['approval/request']}
}
test('only a live, complete approval request accepts a single explicit decision',async()=>{
 const {bridge,events,req,approve}=fixture()
 assert.equal(await approve({...req,callId:'missing'}),'rejected')
 assert.equal(events.length,0)
 const result=approve(req)
 const r=events[0]
 assert.match(r.args,/sample.txt/)
 assert.throws(()=>bridge.reply({...r,sessionId:'two',allow:true}))
 assert.throws(()=>bridge.reply({...r,allow:'true'}))
 bridge.reply({...r,allow:false})
 assert.equal(await result,'rejected')
 assert.throws(()=>bridge.reply({...r,allow:true}))
 const once=approve(req)
 bridge.reply({...events.at(-1),allow:true})
 assert.equal(await once,'allowed-once')
 const cancel=approve(req)
 bridge.clear()
 assert.equal(await cancel,'cancelled')
})
test('question batches support custom / multiple choices, reject stale replies and cancel',async()=>{
 const {bridge,events,ask,req}=fixture()
 const ctrl=new AbortController()
 const prompt={...req,signal:ctrl.signal,questions:[
  {id:'one',question:'choose',multiSelect:true,options:[{label:'a'},{label:'b'}]},
  {id:'two',question:'custom'}]}
 const result=ask(prompt)
 const answers=[{id:'one',selected:['a','b']},{id:'two',selected:[],custom:'text'}]
 const reply={...events[0],answers}
 assert.throws(()=>bridge.reply({...reply,answers:[{id:'one',selected:['unknown']},answers[1]]}))
 bridge.reply(reply)
 assert.deepEqual(await result,{answers})
 const again=ask(prompt),r=events.at(-1)
 ctrl.abort()
 await assert.rejects(again)
 assert.throws(()=>bridge.reply({...r,answers}))
})
test('Markdown implementation routes distinguish instructions from discussion and preserve audio requirements',()=>{
 for(const q of ['按照目录里的 markdown 开发一款游戏','照着 MD 做这个项目','按这个 MD 做项目','请根据 brief.md 实现颜色选择'])assert(fromBrief(q),q)
 for(const q of ['请解释如何按 brief.md 做项目','先不要按 MD 开发游戏','按这个文档做项目吗？','请翻译 brief.md'])assert(!fromBrief(q))
 assert.deepEqual(contract('开发游戏，音响要有重低音和枪击声').needs,{visual:true,audio:true,performance:false})
})
test('a plan alone never completes a Markdown implementation and does not trigger another UI',async t=>{
 const data=mkdtempSync(join(root,'../.qset-local/paused-')),path=join(data,'project'),dir=join(data,'run')
 t.after(()=>rmSync(data,{recursive:true,force:true}))
 mkdirSync(path);mkdirSync(dir);writeFileSync(join(path,'brief.md'),'Build it')
 const views=[]
 const flow=new ProjectFlow({data,notify(){},broadcast(){},send:m=>{if(m.event==='engineering-view')views.push(m)}})
 flow.open=async()=>{}
 flow.host.call=async op=>{
  if(op==='create')return {sessionId:'one'}
  assert.equal(op,'prompt')
  flow.event({event:'tool/call',name:'ask_user_question',sessionId:'one'})
  flow.event({event:'tool/result',name:'ask_user_question',sessionId:'one',failed:true,problem:'invalid arguments'})
  flow.event({event:'assistant/message',sessionId:'one',text:'Here is a plan.'})
  flow.end({reason:'completed'})
 }
 const p={id:'a',path},c={selection:'stub',port:8080,dsh:true,capacity:8192,options:{maxTokens:1024}}
 const question='请按 brief.md 创建 result.txt'
 const plan=flow.propose(p,c,{question})
 const task={id:'old',project:p.id,model:c.selection,mode:'engineering',question,start:Date.now(),count:0}
 await flow.run(task,flow.consume(p,c,{token:plan.token,approved:[]}),new AbortController().signal,dir)
 assert.equal(task.status,'failed')
 assert.equal(task.unfinished,true)
 assert.deepEqual(views,[])
 assert(!flow.state().interaction)
 task.end=Date.now()
 const next=flow.propose(p,c,{resumeOriginal:true,replyTo:task.id},[{...task,engine:'web'}])
 assert.equal(next.sessionId,undefined)
 assert.equal(next.question,question)
 assert.equal(next.prompt.split(question).length,2)
})
