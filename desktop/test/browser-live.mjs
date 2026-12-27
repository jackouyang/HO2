// Independent controls on a disposable copy of completed ledger. Chrome + local vision required.
import {mkdtempSync,cpSync,appendFileSync,readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import assert from 'node:assert/strict'
import {readPlan,snapshotVersion} from '../mission.mjs'
import {journey,verifyRun} from '../journey.mjs'
import {root,models} from '../runtime.mjs'
import {json,save,directory} from '../workspace.mjs'
const dir=mkdtempSync(join(root,'../.qset-local/v05-browser-')),path=join(dir,'candidate')
console.log(dir)
const source=directory(resolve(process.argv[2]))
for(const n of ['ledger.css','index.html','ledger.js','screen.js','qset.journey.json'])cpSync(join(source,n),join(path,n))
const cfg={path,port:8080,model:(await models(8080))[0]},signal=AbortSignal.timeout(130000)
const spec=join(path,'qset.journey.json'),scenario=json(spec)
const verify=async n=>{
 const plan=readPlan(path)
 const run=await journey(cfg,plan,dir,signal,()=>{},snapshotVersion(path,plan).id,n)
 return {plan,run}
}
scenario.steps=[
 {action:'click',target:'#sample'},{action:'click',target:'#apply'},
 {action:'expect',target:'#total',value:'3925.60'},
 {action:'fill',target:'#csv',value:'A01,重复,42\nC03,入库,4.40\nD04,错误,-1\nE05,缺列'},
 {action:'click',target:'#apply'},{action:'expect',target:'#total',value:'3930.00'},
 {action:'expect',target:'#status',value:'新增 1 笔，跳过重复 1 笔，格式错误 2 笔'},
 {action:'press',target:'#reset',value:'Enter'},{action:'expect',target:'#count',value:'0 笔'},
 {action:'expect',target:'#total',value:'0.00'}]
save(spec,scenario)
const good=await verify(1)
verifyRun(path,good.plan,good.run,dir)
const ui=join(path,'screen.js'),before=readFileSync(ui)
appendFileSync(ui,"\nconsole.error('controlled-console-fault');document.querySelector('#apply').addEventListener('click',()=>{const until=performance.now()+230;while(performance.now()<until){}})\n")
assert.throws(()=>verifyRun(path,good.plan,good.run,dir),/旧证据/)
scenario.maxActionMs=135
save(spec,scenario)
const bad=await verify(2)
assert(bad.run.views.every(v=>v.errors.some(s=>s.includes('controlled-console-fault'))))
assert(bad.run.issues.some(s=>s.includes('#apply')&&s.includes('ms 超过')))
assert.throws(()=>verifyRun(path,bad.plan,bad.run,dir))
writeFileSync(ui,before)
scenario.maxActionMs=850
save(spec,scenario)
const clean=await verify(3)
verifyRun(path,clean.plan,clean.run,dir)
const result={dir,views:clean.run.views.map(v=>({width:v.width,steps:v.actions.length,loadMs:v.loadMs,slowest:Math.max(...v.actions.map(a=>a.ms))})),staleRejected:true,faults:bad.run.issues,final:clean.run.issues}
save(join(dir,'control.json'),result)
console.log(JSON.stringify(result))
