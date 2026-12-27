import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,cpSync,appendFileSync} from 'node:fs'
import {join} from 'node:path'
import {root} from '../runtime.mjs'
import {ProjectFlow} from '../project-flow.mjs'
import {lease,readPlan,snapshotVersion,startMission} from '../mission.mjs'
import {hash,save} from '../workspace.mjs'
import {metricFailures,classifyFailure} from '../evidence.mjs'
import {verifyRun} from '../journey.mjs'
import {decompose} from '../coordination.mjs'
const temp=()=>mkdtempSync(join(root,'../.qset-local/v05-spec-'))
const planRoot=()=>{
 const dir=temp()
 cpSync(join(root,'demo-ledger'),dir,{recursive:true})
 return dir
}
test('lease rejects overlapping Q-set writers and releases on exit',()=>{
 const dir=temp(),release=lease(dir)
 try{assert.throws(()=>lease(dir),/正在写入/)}finally{release()}
 lease(dir)()
})
test('reject path traversal, unknown operations, no final oracle and grant drift',()=>{
 const path=planRoot(),file=join(path,'qset.journey.json'),base=JSON.parse(readFileSync(file))
 const plan=readPlan(path)
 for(const patch of [{entry:'../index.html'},{steps:[{action:'eval',target:'#abc'},base.steps.at(-1)]},{steps:base.steps.slice(0,2)},{maxActionMs:-1},{shell:'other'}]){
  save(file,{...base,...patch})
  assert.throws(()=>readPlan(path))
 }
 save(file,{...base,maxActionMs:980})
 assert.throws(()=>snapshotVersion(path,plan),/验收计划已变化/)
})
test('decomposition rejects conflicting writer roles and keeps a safe fallback',async()=>{
 const path=planRoot(),ticket={cfg:{},question:'开发入账工作台',approved:[],journey:readPlan(path)}
 for(const file of ['a.js','A.js','../a','foo.test.js']){
  const work={}
  await decompose(ticket,work,new AbortController().signal,async()=>({content:JSON.stringify(['a.js',file].map(file=>({goal:'demo',file,evidence:'ok'})))}))
  assert.equal(work.planner,'内置规则')
 }
})
test('TAP with zero exit can still fail business criteria, across multiple scripts',()=>{
 const steps=[{exit:0,output:'hello'},{exit:0,output:'# QSET_RESULT {"duplicateRows":3}\r\n'}]
 assert.match(metricFailures(steps,{duplicateRows:0})[0],/duplicateRows/)
 assert.deepEqual(metricFailures(steps,{duplicateRows:3}),[])
 assert.ok(metricFailures([],{duplicateRows:0}).length)
 assert.equal(classifyFailure({reason:'max-tokens'}),'unknown')
 assert.equal(classifyFailure({reason:'not_completed'}),'unknown')
})
test('interrupted verification resumes only with identical content, never from stale frames',()=>{
 const path=planRoot(),dir=temp(),journey=readPlan(path)
 const ticket={cfg:{path},plan:{},question:'test',journey,approved:[]}
 const m=startMission({harness:{}},ticket,dir,()=>{})
 m.update('复测')
 ticket.priorWork=m.work;ticket.resume=true
 assert.ok(startMission({harness:{}},ticket,dir,()=>{}).canResume)
 const content=readFileSync(join(root,'acceptance/v05/screens',JSON.parse(readFileSync(join(root,'acceptance/v05/journey-2.json'))).views[0].shot.hash+'.jpg')),id=hash(content),run={revision:m.work.ready,plan:journey.id,issues:[],pending:[],views:[1280,390].map(width=>({width,height:width===1280?800:844,loadMs:24,errors:[],layout:[],review:{block:false,finding:'ok'},actions:journey.steps.map(a=>({...a,actual:a.value,ms:1,ok:true})),shot:{revision:m.work.ready,hash:id}}))}
 mkdirSync(join(dir,'screens'))
 const file=join(dir,'screens',id+'.jpg')
 writeFileSync(file,content)
 verifyRun(path,journey,run,dir)
 const action=run.views[1].actions.at(-1)
 action.actual='wrong'
 assert.throws(()=>verifyRun(path,journey,run,dir),/结果不匹配/)
 action.actual=action.value
 writeFileSync(file,'tamper')
 assert.throws(()=>verifyRun(path,journey,run,dir),/截图已变更/)
 appendFileSync(join(path,'ledger.js'),'\n// other editor')
 assert.throws(()=>verifyRun(path,journey,run,dir),/旧证据/)
 assert.equal(startMission({harness:{}},ticket,dir,()=>{}).canResume,false)
})
// Inject only DSH events. The actual ProjectFlow manages checkpoints, cancellation and re-entry.
for(const kind of ['timeout','repeat','cancel','permission','max-tokens','context_length_exceeded','max_output_tokens','budget']){
 test('ProjectFlow recovery after a write · '+kind,async()=>{
  const data=temp(),path=join(data,'project'),dir=join(data,'run'),ctrl=new AbortController()
  mkdirSync(path)
  const flow=new ProjectFlow({data,send(){},broadcast(){},notify(){}})
  const calls=[]
  flow.open=async()=>{}
  flow.host.call=async(op,args)=>{
   if(op==='create')return {sessionId:'s'+calls.length}
   if(op==='cancel')return
   assert.equal(op,'prompt')
   calls.push(args)
   if(calls.length===1){
    writeFileSync(join(path,'out.js'),'// preserved')
    if(kind==='cancel')ctrl.abort()
    else if(kind==='repeat')flow.event({event:'stalled',name:'read'})
    else if(kind==='budget')for(let i=0;i<20;i++)flow.event({event:'model',tools:[]})
   }
   if(kind!=='cancel')flow.end({reason:calls.length===2?'completed':kind==='repeat'?'cancelled':kind})
  }
  const ticket={cfg:{path,context:8192},approved:[],retry:true,prompt:'write',question:'write',plan:{complex:false,repair:true,criteria:[],needs:{}}}
  const t={question:'write',mode:'engineering',count:0,start:Date.now()}
  await flow.run(t,ticket,ctrl.signal,dir)
  const expected=['timeout','repeat','context_length_exceeded','max_output_tokens'].includes(kind)
  assert.equal(calls.length,expected?2:1)
  if(expected){
   assert.match(calls[1].text,/out\.js/)
   assert.notEqual(calls[0].sessionId,calls[1].sessionId)
   assert.equal(t.harness.work.recoveries.length,1)
  }
  assert.equal(t.status,expected?'answered':kind==='cancel'?'cancelled':'failed')
  assert.equal(readFileSync(join(path,'out.js'),'utf8'),'// preserved')
  assert.deepEqual(t.harness.work.changed,['out.js'])
  assert.notEqual(t.harness.decision,'accepted')
 })
}
