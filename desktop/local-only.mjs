// DSH process: one localhost target, scoped tools and a finite request budget.
import {Socket} from 'node:net'
import assert from 'node:assert/strict'
import {appendFileSync} from 'node:fs'
import {Monitor,advice} from './support/policy.mjs'
import {hash} from './workspace.mjs'
import {thinkingOptions} from './studio.mjs'
import {observeRate} from './tps.mjs'
const {LOCAL_PORT,LOCAL_MODEL,QSET_LOG,QSET_MODE}=process.env
const connect=Socket.prototype.connect
Socket.prototype.connect=function(...args){
 const o=Array.isArray(args[0])?args[0][0]:args[0]
 assert(o?.host==='127.0.0.1'&&Number(o.port)===Number(LOCAL_PORT)&&!o.path)
 return connect.apply(this,args)
}
const send=globalThis.fetch,limit=14,seen=new Set(),m=new Monitor({limit,change:QSET_MODE==='develop'})
let step=0
globalThis.fetch=async(input,init)=>{
 const req=new Request(input,init)
 assert.equal(req.url,'http://127.0.0.1:'+LOCAL_PORT+'/v1/chat/completions')
 assert.equal(req.method,'POST')
 const b=await req.clone().json()
 assert.equal(b.model,LOCAL_MODEL)
 const allowed=QSET_MODE==='develop'?['read','edit','write','run_tests','list_files']:['read','list_files']
 if(process.env.QSET_SEARCH==='1')allowed.push('grep','glob')
 assert(b.tools.every(t=>allowed.includes(t.function.name)))
 assert(step<limit,'Request budget reached')
 const calls=new Map(b.messages.flatMap(msg=>msg.tool_calls??[]).map(c=>[c.id,c.function]))
 let last
 const before=m.alerts.length,tools=[]
 for(const msg of b.messages){
  if(msg.role!=='tool'||seen.has(msg.tool_call_id))continue
  last=msg
  seen.add(msg.tool_call_id)
  if(step===0)continue // Resumed SDK history predates this request budget.
  const tool=calls.get(msg.tool_call_id)
  if(!tool)continue
  const s=String(msg.content),kind=s.includes('Path or tool denied')?'denied':s.includes('old_string was not found')?'conflict':s.startsWith('Error:')?'error':tool.name==='run_tests'?'test':['read','list_files','grep','glob'].includes(tool.name)?'read':'write'
  tools.push(tool.name)
  m.observe({kind,key:hash(tool.arguments+s),status:s.startsWith('PASS')?'green':'red'})
 }
 m.observe({kind:'request',step:++step})
 const signals=m.alerts.slice(before).map(x=>x.code)
 appendFileSync(QSET_LOG,JSON.stringify({step,model:LOCAL_MODEL,tools,signals,time:Date.now()})+'\n')
 const current=step
 let outgoing=req
 const inject=signals.length&&typeof last?.content==='string'
 if(inject||process.env.QSET_THINKING){
  if(process.env.QSET_THINKING)Object.assign(b,thinkingOptions(process.env.QSET_THINKING))
  if(inject)last.content+='\n[Harness] '+signals.map(k=>advice[k]).join(' ')
  const headers=new Headers(req.headers)
  headers.delete('content-length')
  outgoing=new Request(req.url,{headers,method:'POST',body:JSON.stringify(b),signal:req.signal})
 }
 const response=await send(outgoing,{redirect:'error'})
 return observeRate(response,(tps,estimated)=>appendFileSync(QSET_LOG+'.tps',JSON.stringify({step:current,tps,estimated})+'\n'))
}
