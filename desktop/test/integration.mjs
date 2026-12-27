// Opt-in real Studio + DSH trial. Never points at the desktop user profile.
import {join} from 'node:path'
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {root} from '../runtime.mjs'
const base=join(root,'../.qset-local/integration')
mkdirSync(base,{recursive:true})
const data=mkdtempSync(join(base,'live-')),report=[]
console.log(data)
function controller(){
 const child=spawn(process.execPath,[join(root,'main.mjs')],{cwd:root,windowsHide:true,env:{...process.env,QSET_DATA:data},stdio:['pipe','pipe','inherit']})
 let i=0,final,timer,delta=0
 const waiting=new Map()
 createInterface({input:child.stdout}).on('line',line=>{
  const m=JSON.parse(line)
  if(m.event==='delta')delta++
  if(m.event==='task'&&m.value.end&&final){clearTimeout(timer);final(m.value);final=null}
  if(waiting.has(m.id)){waiting.get(m.id)(m);waiting.delete(m.id)}
 })
 const call=(op,args={})=>new Promise((ok,no)=>{
  const id=++i
  waiting.set(id,m=>m.error?no(Error(m.error)):ok(m.result))
  child.stdin.write(JSON.stringify({op,args,id})+'\n')
 })
 const run=async input=>{
  delta=0
  const pre=await call('prepare',input)
  if(pre.plan)await assert.rejects(call('start',{...input,token:'bad'}),/计划/)
  const completion=new Promise((ok,no)=>{final=ok;timer=setTimeout(()=>no(Error('timeout')),245000)})
  await call('start',{...input,token:pre.token})
  const t=await completion
  const record={mode:t.mode,status:t.status,engine:t.engine,resumed:t.resumed,reason:t.reason,count:t.count,tests:t.checks?.tests,exit:t.checks?.run?.exit,tps:t.tps,estimated:t.estimated,changed:t.files.map(f=>f.key),delta,ms:t.end-t.start}
  report.push(record);console.log(record,t.error||'')
  writeFileSync(join(data,'result.json'),JSON.stringify(report,null,2))
  assert(!t.error,t.error)
  return t
 }
 return {call,run,close:async()=>{clearTimeout(timer);child.stdin.end();await once(child,'close')}}
}
let c=controller()
try{
 const {projects}=await c.call('hello')
 const project=projects.find(p=>p.name==='发票金额工具')
 await c.call('switch',{id:project.id})
 const conn=await c.call('settings',{port:8080,context:process.argv.includes('--legacy')?8192:32768,options:{thinking:'none',maxTokens:2048}})
 assert.equal(conn.selection,'Qwen4-35B-A3B-Q4_K_M')
 const source=()=>c.call('source',{key:'money.js'})
 const before=await source()
 const attachment={name:'错误报告.txt',text:readFileSync(join(project.path,'错误报告.txt'),'utf8')}
 const search=await c.call('search',{q:'toCents'})
 assert.equal(search.length,3)
 const red=await c.run({question:'运行项目测试'})
 assert.equal(red.checks.run.exit,1)
 const first=await c.run({question:'请分析这个项目的错误报告。用 grep 搜索 toCents，读取 @invoice.js 和换算函数，给出两个具体可行的修复方案，先不要修改。',attachment})
 assert.equal(first.engine,'sdk');assert.equal(first.status,'answered')
 assert(first.events.some(e=>e.text.includes('全文搜索')))
 await c.close()
 c=controller()
 await c.call('connect')
 const next=await c.run({replyTo:first.id,question:'那第二个方案具体怎么改？只读，简短说一下。'})
 assert(next.resumed)
 assert.equal((await c.call('hello')).project.last,next.id)
 const dev=await c.run({replyTo:next.id,question:'按第二个方案改，修复 money.js，运行测试并复测。'})
 assert.equal(dev.status,'ready')
 assert.equal(dev.checks.run.exit,0);assert.equal(dev.checks.tests,3)
 assert.equal(await source(),before)
 const diff=await c.call('diff',{id:dev.id,key:'money.js'})
 assert(diff.lines.length>0)
 await c.call('apply',{id:dev.id})
 assert.notEqual(await source(),before)
 await c.call('undo',{id:dev.id})
 assert.equal(await source(),before)
 const thread=await c.call('thread',{id:dev.id})
 assert.equal(thread.turns.length,3)
 assert.equal(thread.turns[0].attachment.text,attachment.text)
 const exported=JSON.parse((await c.call('export',{id:dev.id,format:'json'})).text)
 assert.equal(exported.turns.length,3)
 const chat=await c.run({question:'请用一句话介绍递归。'})
 assert(chat.answer&&report.at(-1).delta>0)
 console.log('PASS · Studio → SDK → resume → review → Node → apply → undo → chat')
}finally{await c.close()}
