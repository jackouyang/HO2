// Uses only disposable fixtures under F: and the existing local Studio model.
import {join} from 'node:path'
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,cpSync} from 'node:fs'
import {spawn,spawnSync} from 'node:child_process'
import {createInterface} from 'node:readline'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {root} from '../runtime.mjs'
const local=join(root,'../.qset-local')
mkdirSync(local,{recursive:true})
const data=mkdtempSync(join(local,'engineering-trial-'))
console.log(data)
const facts=[]
function start(){
 const p=spawn(process.execPath,[join(root,'main.mjs')],{windowsHide:true,env:{...process.env,QSET_DATA:data},stdio:['pipe','pipe','inherit']})
 let seq=0,finish,timer,currentId
 const pending=new Map()
 createInterface({input:p.stdout}).on('line',line=>{
  const m=JSON.parse(line)
  if(m.event==='state'&&m.value.engineering?.interaction&&finish){
   console.error('Interactive request in unattended fixture, cancelling')
   void call('cancel',{id:currentId}).catch(()=>{})
  }
  if(m.event==='task'){
   const t=m.value;currentId=t.id
   if(t.end&&finish){clearTimeout(timer);finish(t);finish=null}
   else console.log(t.events.at(-1)?.text||t.status)
  }
  pending.get(m.id)?.(m)
 })
 const call=(op,args={})=>new Promise((ok,no)=>{
  const id=++seq
  pending.set(id,m=>{pending.delete(id);if(m.error)no(Error(m.error));else ok(m.result)})
  p.stdin.write(JSON.stringify({op,args,id})+'\n')
 })
 const run=async (input,approved)=>{
  const plan=await call('prepare',input)
  assert.equal(plan.engineering,true)
  for(const label of approved)assert(plan.stack.available.includes(label))
  const completion=new Promise((ok,no)=>{finish=ok;timer=setTimeout(()=>no(Error('timeout')),200000)})
  await call('engineeringStart',{token:plan.token,approved})
  const t=await completion
  facts.push({question:t.question,status:t.status,error:t.error,reason:t.reason,ms:t.end-t.start,engine:t.engine,sessionId:t.sessionId,toolset:t.toolset,records:t.records,retro:t.retro,quality:t.quality,checks:t.verification?.map(({label,exit})=>({label,exit})),tps:t.tps,estimated:t.estimated,decision:t.harness?.decision,route:t.harness?.route})
  writeFileSync(join(data,'trial.json'),JSON.stringify(facts,null,2))
  console.log(t.status,t.error,t.answer.slice(0,220))
  return t
 }
 return {run,call,close:async()=>{clearTimeout(timer);p.stdin.end();await once(p,'exit')}}
}
let c=start()
try{
 const {projects}=await c.call('hello')
 const project=projects.find(x=>x.name==='迭代看板')
 const path=project.path
 const original=readFileSync(join(path,'board.test.js'),'utf8')
 const test=()=>spawnSync(process.execPath,['--test','board.test.js'],{cwd:path,windowsHide:true,encoding:'utf8'})
 assert.equal(test().status,1)
 const docs=join(path,'docs');mkdirSync(docs)
 for(let i=0;i<430;i++)writeFileSync(join(docs,'module-'+i+'.txt'),'reference\n'.repeat(3100))
 writeFileSync(join(path,'notes.md'),'KEEP ME')
 assert((await c.call('switch',{id:project.id})).project.large)
 assert((await c.call('connect')).selection)
 const plan=await c.call('engineeringPlan',{question:'build'})
 await assert.rejects(c.call('engineeringStart',{token:plan.token,approved:['echo arbitrary']}),/批准/)
 await assert.rejects(c.call('engineeringStart',{token:plan.token,approved:[]}),/确认/)
 const t=await c.run({question:'请让一个子代理只读审查 board.js 的就绪条件，用 send_message 汇报给你。先用 mcp__qset__verify 复现，根据证据仅修复 board.js，复测并保留全部原测试。本次是无人值守的本地示例，按 README.md 的标准自行完成，不要用 pwsh 或向用户提问。'},['node --test'])
 assert.equal(t.quality,'passed')
 assert.equal(t.status,'answered')
 assert(t.records.some(r=>r.name==='subagent'&&r.status==='completed'))
 assert(t.records.some(r=>r.name==='mcp__qset__verify'&&r.status==='failed'))
 assert(t.records.some(r=>r.name==='mcp__qset__verify'&&r.status==='completed'))
 assert.equal(test().status,0)
 assert.equal(readFileSync(join(path,'board.test.js'),'utf8'),original)
 assert.equal(readFileSync(join(path,'notes.md'),'utf8'),'KEEP ME')
 await assert.rejects(c.call('switch',{id:projects[0].id}),/结束/)
 await c.call('engineeringStop')
 await c.close()
 c=start()
 await c.call('connect')
 const follow=await c.run({replyTo:t.id,question:'上轮只改了哪一个源码文件？只回答文件名，禁止使用工具。'},[])
 assert.equal(follow.sessionId,t.sessionId)
 assert.match(follow.answer,/board\.js/i)
 assert.equal(follow.quality,'unchecked')
 assert.equal((await c.call('thread',{id:follow.id})).turns.length,2)
 await c.call('engineeringStop')
 console.log('PASS project over legacy limits + MCP + delegation + repair + independent verification + restart + native session resume')
}finally{await c.close()}
