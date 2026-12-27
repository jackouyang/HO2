import {test} from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {cpSync,mkdtempSync,writeFileSync,readFileSync,appendFileSync,mkdirSync} from 'node:fs'
import {inferExport,assertSource,verifyCsv} from '../export-plan.mjs'
import {learn,capability,disableCapability,enableLearning,holdout,paused,synthesize,checkRecipe} from '../evolution.mjs'
import {hash} from '../workspace.mjs'
import {root} from '../runtime.mjs'
import {decide} from '../integration.mjs'
import {ProjectFlow} from '../project-flow.mjs'
import {snapshotVersion} from '../mission.mjs'
import {assess} from '../harness.mjs'
test('resume reconstructs the same automatic plan and blocks changed data',()=>{
 const {src:path,data}=setup()
 const flow=new ProjectFlow({data}),p={id:'demo',path}
 const c={port:8080,selection:'test',dsh:true,capacity:8192,options:{thinking:'none',maxTokens:2048}}
 const question='请实现 CSV 导出，状态=已支付。'
 const pre=flow.propose(p,c,{question})
 const work={plan:pre.journey.id,ready:snapshotVersion(path,pre.journey).id,exportQuery:question}
 const prev={mode:'engineering',model:c.selection,sessionId:'s',harness:{work}}
 const next=flow.propose(p,c,{question:'继续验收'},[prev])
 assert(next.resume)
 assert(flow.consume(p,c,{token:next.token,journey:true,approved:[]}).resume)
 appendFileSync(join(path,'orders.json'),' ')
 assert.throws(()=>flow.propose(p,c,{question:'继续验收'},[prev]))
})
test('a green command does not approve an unverified download',()=>{
 assert.equal(assess({quality:'passed',harness:{downloadPending:true,needs:{},reviews:{}}}),'pending')
})
test('tool constraint is not a veto on the requested edit',()=>{
 for(const goal of ['请开发订单明细的 CSV 导出','请实现库存快照的下载报表']){
  const q=goal+'。只修改 export.js，用 mcp__qset__verify 验证，不用 shell。'
  assert.equal(decide(q,{},[]).mode,'develop')
  for(const suffix of ['不要修改。','仅分析。','怎么做？','只读。'])assert.notEqual(decide(q+suffix,{},[]).mode,'develop')
 }
})
const temp=()=>mkdtempSync(join(root,'../.qset-local/ev06-'))
function setup(){
 const data=temp(),src=join(data,'source'),dst=join(data,'destination')
 cpSync(join(root,'demo-orders'),src,{recursive:true})
 cpSync(join(root,'demo-inventory'),dst,{recursive:true})
 const plan=inferExport(src,'请开发订单 CSV 导出，全部筛选结果，状态=已支付。',data)
 const text=plan.csv.expected.map(row=>row.map(x=>'"'+x.replaceAll('"','""')+'"').join(',')).join('\r\n')
 const run={issues:[],pending:[],revision:'abc',plan:plan.id,views:[{},{}]}
 const train=()=>learn(data,plan,run,text,[])
 return {data,src,dst,plan,run,text,train}
}
const request='实现库存报表下载，包含全部记录'
test('cross-project transfer enables implicit task, stays off for copy edits',()=>{
 const {src,dst,data,plan,train}=setup()
 assert.equal(plan.csv.expected.length,5)
 assert.equal(inferExport(dst,request,data),null)
 const e=train()
 assert.equal(e.state,'新能力已启用')
 assert.deepEqual(e.result,{total:9,misses:0,falseAlarms:0,baselineMisses:3})
 const next=inferExport(dst,request,data)
 assert.equal(next.csv.recipe.digest,e.digest)
 assert.notEqual(next.csv.origin,e.origin)
 assert.equal(next.csv.expected[0][0],'货号')
 assert(!JSON.stringify(capability(data)).includes('路,桥'))
 for(const q of ['改写导出按钮文案，全部大写','只改样式，所有下载按钮','修改全部订单导出为 PDF','开发导出筛选数据','你好'])assert.equal(inferExport(src,q,data),null)
})
test('frozen source, changed recipe and mutated evidence cannot be reused',()=>{
 const {src,data,plan,text}=setup()
 assertSource(src,plan)
 const item={digest:hash(text),audit:{ok:true,rows:4}}
 mkdirSync(join(data,'artifacts'))
 const file=join(data,'artifacts',item.digest+'.bin')
 writeFileSync(file,text)
 assert.equal(verifyCsv(data,plan,item),text)
 appendFileSync(file,'x')
 assert.throws(()=>verifyCsv(data,plan,item))
 appendFileSync(join(src,'orders.json'),'\n')
 assert.throws(()=>assertSource(src,plan))
 plan.csv.expected.pop()
 assert.throws(()=>assertSource(src,plan))
})
test('pending, failed, invalid sample and failed holdout cannot promote',()=>{
 const {run,plan,train,data}=setup()
 run.pending.push('review')
 assert.throws(train)
 run.pending=[];run.issues.push('bad')
 assert.throws(train)
 run.issues=[]
 assert.throws(()=>learn(data,plan,run,'wrong',[]))
 assert.equal(capability(data),null)
 assert(holdout((t,e)=>checkRecipe(['count'],t,e)).misses>0)
 assert(holdout(()=>false).falseAlarms>0)
 assert.throws(()=>synthesize([['a'],['1']]))
})
test('disable, relearn and corrupt file fallback leave explicit path intact',()=>{
 const {train,data,dst}=setup()
 train()
 disableCapability(data)
 assert(paused(data))
 assert.equal(train().state,'已暂停')
 assert.equal(inferExport(dst,request,data),null)
 assert(inferExport(dst,request+' CSV',data))
 enableLearning(data)
 assert(!paused(data))
 train()
 assert(capability(data))
 writeFileSync(join(data,'capabilities/csv-v1.json'),'{')
 assert(paused(data))
 assert.equal(inferExport(dst,request,data),null)
})
test('unseen values, duplicate multiplicity and arbitrary row order',()=>{
 const {train}=setup(),p=train().program
 const e=[['货品','存量'],['笔','1'],['笔','1'],['本','2']]
 for(const [text,ok] of [['本,2\n笔,1\n笔,1',true],['本,2\n本,2\n笔,1',false],['本,2\n笔,2\n笔,1',false],['本,2\n笔,1',false]])assert.equal(checkRecipe(p,'货品,存量\n'+text,e),ok)
})
