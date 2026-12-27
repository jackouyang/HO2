// Opt-in Studio + DSH acceptance. Simulate a regression between the agent's pass and independent verification.
import {join} from 'node:path'
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {root,models,health} from '../runtime.mjs'
import {ProjectFlow} from '../project-flow.mjs'
const data=mkdtempSync(join(root,'../.qset-local/repair-live-'))
console.log(data)
const path=join(data,'delivery')
mkdirSync(path)
const file=join(path,'dispatch.js'),testFile=join(path,'dispatch.test.js')
const broken='module.exports = (stock, reserved) => stock + reserved\n'
const testSource="const test=require('node:test'), assert=require('node:assert/strict'), free=require('./dispatch.js')\ntest('reserved units cannot be sold',()=>assert.equal(free(17,6),11))\ntest('availability never negative',()=>assert.equal(free(3,8),0))\n"
writeFileSync(testFile,testSource)
writeFileSync(file,broken)
let injected=false
const flow=new ProjectFlow({data,send:()=>{},broadcast:()=>{},notify:(t,kind,msg)=>{
 console.log(kind,msg)
 if(!injected&&msg.startsWith('工作台独立复测')){
  assert.notEqual(readFileSync(file,'utf8'),broken)
  writeFileSync(file,broken)
  injected=true
 }
}})
const port=8080,selection=(await models(port))[0]
assert.match(selection,/Q4_K_M/)
const c={port,selection,dsh:true,...await health(port,selection),options:{thinking:'none',maxTokens:2048}}
const p={id:'accept',path}
const question='请修改 dispatch.js，只修复库存分配的计算逻辑。可售数量为库存减去预留数，不能小于0。先用 mcp__qset__verify 复现，改好以后使用它复测。不要运行 pwsh。保留原测试。'
const plan=flow.propose(p,c,{question})
const ticket=flow.consume(p,c,{token:plan.token,approved:['node --test'],retry:true})
assert.ok(ticket.retry)
const t={question,start:Date.now(),count:0,mode:'engineering',model:selection}
try{
 await flow.run(t,ticket,AbortSignal.timeout(150000),data)
 const summary={selection,injected,checks:t.harness.attempts.map(a=>({quality:a.quality,ms:a.ms,key:a.key})),decision:t.harness.decision,requests:t.count,error:t.error}
 assert.equal(readFileSync(testFile,'utf8'),testSource)
 console.log(summary)
 assert.deepEqual(summary.checks.map(x=>x.quality),['failed','passed'])
 assert.equal(summary.decision,'accepted')
 // Execute hidden cases inside a permission-limited Node child.
 const {spawnSync}=await import('node:child_process')
 const extra=spawnSync(process.execPath,['--permission','--allow-fs-read=.','-e',"const f=require('./dispatch.js');for(const [s,r] of [[0,0],[7,0],[8,8],[300,187],[8,30]])if(f(s,r)!==Math.max(0,s-r))process.exit(1)"],{cwd:path,windowsHide:true,timeout:4000})
 assert.equal(extra.status,0)
 summary.hiddenCases=5
 writeFileSync(join(data,'result.json'),JSON.stringify(summary,null,2))
}finally{await flow.stop()}
