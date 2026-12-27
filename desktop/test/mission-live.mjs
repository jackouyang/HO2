// Real Q4 + DSH on a disposable project. Controlled faults occur AFTER the first implementation.
import {mkdtempSync,mkdirSync,cpSync,appendFileSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {ProjectFlow} from '../project-flow.mjs'
import {root,models,health} from '../runtime.mjs'
import {save,hash} from '../workspace.mjs'
import assert from 'node:assert/strict'
const data=mkdtempSync(join(root,'../.qset-local/v05-live-')),path=join(data,'清单'),dir=join(data,'run')
console.log(data)
cpSync(join(root,'demo-ledger'),path,{recursive:true})
mkdirSync(dir)
const checks=['ledger.test.js','shape.test.js','business.test.js','qset.journey.json']
const pinned=checks.map(n=>hash(readFileSync(join(path,n))))
const question='请开发 CSV 入账页面。现有页面已写好，请实现 ledger.js 的 merge(existing,text)，保留浏览器全局函数和 Node 导出，按 ledger.test.js 的规格完成解析、去重和金额校验。每个非空数据行必须恰好三列，否则计入 errors，无需引号规则。返回的 rows 必须总是保留已有数据（原顺序）再追加新数据。累计金额和重复导入反馈必须正确，桌面与手机宽度均可用。只可改 ledger.js、screen.js、ledger.css，不改验收文件。先实现核心，再使用 mcp__qset__verify 检查，工作台会独立验收界面。有界面反例再修改对应文件。不调用 shell，不问用户。'
let injected=false
const file=n=>join(path,n)
const source=n=>readFileSync(file(n),'utf8')
const flow=new ProjectFlow({data,send:()=>{},broadcast:()=>{},notify:(t,k,text)=>{
 console.log(k,text)
 if(!injected&&text.startsWith('工作台独立复测')){
  injected=true
  cpSync(path,join(data,'before-injection'),{recursive:true})
  appendFileSync(file('ledger.css'),'\n@media(max-width:520px){#apply{min-width:450px}}\n')
  writeFileSync(file('screen.js'),source('screen.js').replace('result.duplicates+','(result.duplicates+1)+'))
  save(join(data,'injection.json'),{time:Date.now(),changes:['ledger.css · phone button min-width 450px','screen.js · duplicate count +1']})
 }
}})
const port=8080,selection=(await models(port))[0]
assert.match(selection,/Q4_K_M/)
const p={id:'night',path},c={port,selection,dsh:true,capacity:65536,...await health(port,selection),options:{thinking:'none',maxTokens:4096}}
const plan=flow.propose(p,c,{question})
assert(plan.journey&&plan.plan.repair)
const ticket=flow.consume(p,c,{token:plan.token,approved:['node --test'],journey:true,retry:true})
const t={id:'night',start:Date.now(),question,mode:'engineering',model:selection,count:0,answer:''}
try{
 await flow.run(t,ticket,AbortSignal.timeout(310000),dir)
 t.end=Date.now()
 const h=t.harness
 const summary={data,decision:h.decision,ms:t.end-t.start,requests:t.count,error:t.error,injected,attempts:h.attempts.map(a=>a.quality),runs:h.work.runs.map(r=>({issues:r.issues,pending:r.pending})),answer:t.answer}
 console.log(JSON.stringify(summary))
 save(join(data,'summary.json'),summary)
 save(join(dir,'meta.json'),t)
 assert.deepEqual(checks.map(n=>hash(source(n))),pinned)
 assert(injected)
 assert.deepEqual(summary.attempts,['failed','passed'])
 assert.equal(h.decision,'accepted')
}finally{await flow.stop()}
