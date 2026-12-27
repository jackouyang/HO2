import {mkdtempSync,mkdirSync,cpSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {ProjectFlow} from '../project-flow.mjs'
import {root,models,health} from '../runtime.mjs'
import {save,hash} from '../workspace.mjs'
import {inferExport} from '../export-plan.mjs'
import assert from 'node:assert/strict'
const data=mkdtempSync(join(root,'../.qset-local/v06/live-'))
console.log(data)
const port=8080,selection=(await models(port))[0]
assert.match(selection,/Q4_K_M/)
const c={port,selection,dsh:true,capacity:65536,...await health(port,selection),options:{thinking:'none',maxTokens:3072}}
const results=[]
for(const id of ['orders','inventory']){
 const inventory=id==='inventory'
 const path=join(data,id),dir=join(data,id+'-run')
 mkdirSync(dir)
 cpSync(join(root,'demo-'+id),path,{recursive:true})
 const question=(inventory?'请实现库存快照的下载报表，包含全部库存记录。':'请开发订单明细的 CSV 导出，导出全部筛选结果，状态=已支付。')+'只修改 export.js 中的 encodeRows(rows)，返回含表头的文本，按输入对象的字段顺序，保留原值，正确处理逗号、引号和换行。保留原下载函数和 Node 入口，保持页面、原始数据与测试不变。用 mcp__qset__verify 验证，不用 shell。'
 const keys=['index.html',inventory?'stock.json':'orders.json','export.test.js']
 const pinned=()=>keys.map(k=>hash(readFileSync(join(path,k))))
 const base=pinned()
 let injected=false
 const flow=new ProjectFlow({data,send:()=>{},broadcast:()=>{},notify:(t,k,text)=>{
  console.log(k,text.slice(0,140))
  if(!injected&&text.startsWith('工作台独立复测')){
   injected=true
   const src=join(path,'export.js'),s=readFileSync(src,'utf8')
   writeFileSync(join(dir,'before.txt'),s)
   const head=/function\s+encodeRows\s*\(\s*rows\s*\)\s*\{/
   assert(head.test(s))
   writeFileSync(src,s.replace(head,m=>m+'\n '+(inventory?'rows=[...rows.slice(0,-1),rows[0]];':'rows=rows.slice(0,2);')+'\n'))
   writeFileSync(join(dir,'injected.txt'),readFileSync(src))
  }
 }})
 const plan=flow.propose({path,id},c,{question})
 assert(plan.journey?.csv&&plan.plan.repair)
 assert.equal(!!plan.journey.csv.recipe,inventory)
 assert.equal(plan.journey.csv.implicit,inventory)
 const ticket=flow.consume({path,id},c,{token:plan.token,approved:['node --test'],journey:true,retry:true})
 const t={id,start:Date.now(),question,mode:'engineering',model:selection,count:0,answer:''}
 try{
  await flow.run(t,ticket,AbortSignal.timeout(210000),dir)
  const h=t.harness
  const summary={id,decision:h.decision,ms:Date.now()-t.start,requests:t.count,error:t.error,injected,attempts:h.attempts.map(a=>a.quality),runs:h.work.runs.map(r=>({issues:r.issues,pending:r.pending})),evolution:h.work.evolution}
  results.push(summary)
  save(join(data,'summary.json'),results)
  console.log(JSON.stringify(summary))
  assert.deepEqual(pinned(),base)
  assert(injected)
  assert.deepEqual(summary.attempts,['failed','passed'])
  assert.equal(h.attempts[0].steps[0].exit,0)
  assert.equal(h.decision,'accepted')
  assert(h.work.runs[0].views.every(v=>v.actions[0].audit?.code===(inventory?'duplicate':'missing')))
  if(inventory)assert(h.work.runs[0].views.every(v=>v.actions[0].reuse.pass===false))
  assert(inventory?h.work.evolution.transferred:h.work.evolution.state==='新能力已启用')
 }finally{await flow.stop()}
}
