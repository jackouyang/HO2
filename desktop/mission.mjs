import {browserKeys,verifiedBrowserFile} from './resources/three.mjs'
import {existsSync,mkdirSync,readFileSync,unlinkSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {ensure,hash,scan,safe,directory,save,json,textFile} from './workspace.mjs'
import {reconcile} from './evidence.mjs'
import {assertSource} from './export-plan.mjs'

const filename='qset.journey.json'
const key=/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/
const selector=s=>typeof s==='string'&&/^[#.a-zA-Z][a-zA-Z0-9_-]{0,64}$/.test(s)
const bounded=(x,lo,hi)=>Number.isInteger(x)&&x>=lo&&x<=hi
export function readPlan(path){
 if(!existsSync(join(path,filename)))return null
 const text=textFile(safe(path,filename))
 ensure(text.length<=16000,'验收计划过长')
 const plan=JSON.parse(text)
 const {entry,steps,required,limits={},maxLoadMs,maxActionMs}=plan
 ensure(Object.keys(plan).every(k=>['entry','steps','required','limits','maxLoadMs','maxActionMs'].includes(k)),'未知验收字段')
 ensure(typeof entry==='string'&&entry.endsWith('.html')&&safe(path,entry),'页面入口无效')
 ensure(Array.isArray(required)&&bounded(required.length,1,12)&&required.every(selector),'请指定 1–12 个可见元素')
 ensure(bounded(maxLoadMs,50,15000)&&bounded(maxActionMs,10,5000),'验收耗时预算无效')
 ensure(limits&&typeof limits==='object'&&!Array.isArray(limits)&&Object.keys(limits).length<=12&&Object.entries(limits).every(([k,v])=>key.test(k)&&Number.isFinite(v)&&v>=0),'指标上限无效')
 ensure(Array.isArray(steps)&&bounded(steps.length,2,24)&&steps.some(x=>['click','press'].includes(x.action))&&steps.at(-1).action==='expect','需要真实操作及最终断言')
 for(const {action,target,value} of steps){
  ensure(selector(target)&&['press','click','fill','expect'].includes(action),'只允许简单元素选择器和内置操作')
  if(action==='click')continue
  ensure(typeof value==='string'&&bounded(value.length,1,1400),'输入值无效')
  if(action==='press')ensure(['Enter','Tab','Space','Escape','ArrowDown','ArrowUp'].includes(value),'按键无效')
 }
 return {entry,steps,required,limits,maxLoadMs,maxActionMs,id:hash(text)}
}
export function snapshotVersion(path,plan){
 ensure(directory(path)===path,'项目位置已变化')
 if(plan?.csv)assertSource(path,plan)
 else if(plan)ensure(readPlan(path)?.id===plan.id,'验收计划已变化，请核对后重新授权')
 const files=Object.create(null)
 for(const name of scan(path,{namesOnly:true}).names)files[name]=hash(readFileSync(safe(path,name)))
 for(const key of browserKeys()){
  if(Object.hasOwn(files,key)||!existsSync(join(path,key)))continue
  const buf=verifiedBrowserFile(path,key)
  if(buf)files[key]=hash(buf)
 }
 return {files,id:hash(JSON.stringify(files))}
}
// Single writer per project across this installation. All independent checks only read.
export function lease(path){
 const base=join(import.meta.dirname,'../.qset-local/project-leases')
 mkdirSync(base,{recursive:true})
 const lock=join(base,hash(directory(path).toLowerCase())+'.json')
 const id=randomUUID()
 try{writeFileSync(lock,JSON.stringify({pid:process.pid,id}),{flag:'wx'})}
 catch(e){
  if(e.code!=='EEXIST')throw e
  const current=json(lock)
  ensure(Number.isSafeInteger(current.pid)&&current.pid>0,'工程锁需要核对')
  try{process.kill(current.pid,0);throw Error('另一个工作台正在写入该项目')}
  catch(reason){
   if(reason.code!=='ESRCH')throw reason
   ensure(json(lock).id===current.id,'工程占用状态已变更')
   unlinkSync(lock)
   writeFileSync(lock,JSON.stringify({pid:process.pid,id}),{flag:'wx'})
  }
 }
 return ()=>{if(existsSync(lock)&&json(lock).id===id)unlinkSync(lock)}
}
export function startMission(t,ticket,dir,note){
 const {cfg,journey,priorWork}=ticket
 const path=cfg.path
 let base
 try{base=snapshotVersion(path,journey)}catch(e){if(journey)throw e}
 const tasks=[
  ['规划','工作台','核对范围、资源和版本'],
  ['实现','主代理',ticket.plan.team?'整合只读审查与代码修改':'实现需求并自测'],
  ['复测','独立检查器',ticket.approved.join(' · ')||'核对变更'],
  ...(journey?[['体验','浏览器和本机视觉模型','双尺寸操作、断言、布局与时延']]:[]),
  ['交付','工作台','核对证据与剩余风险']
 ].map(([phase,owner,goal])=>({phase,owner,goal,status:'waiting'}))
 const work=t.harness.work={tasks,limit:ticket.plan.complex?42:20,seconds:ticket.plan.complex?360:180,
   base:base?.id,changed:[],runs:[],recoveries:[],context:cfg.context,plan:journey?.id}
 const canResume=!!(journey&&priorWork?.ready&&priorWork.ready===base?.id&&priorWork.plan===journey.id&&ticket.resume)
 work.resumed=canResume
 const update=(phase,status='active')=>{
  const current=tasks.find(x=>x.phase===phase)
  if(current){
   if(status==='active')for(const x of tasks)if(x.status==='active')x.status='done'
   current.status=status
  }
  work.phase=phase
  if(base){
   const version=snapshotVersion(path,journey)
   work.revision=version.id
   work.changed=reconcile(base.files,version.files).slice(0,60)
  }
  if(phase==='复测'&&status==='active')work.ready=work.revision
  save(join(dir,'progress.json'),{session:t.sessionId,work,count:t.count})
  if(current&&status==='active')note('stage',phase+' · '+current.owner+' · '+current.goal)
 }
 return {work,update,canResume}
}
