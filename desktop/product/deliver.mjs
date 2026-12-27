import {mkdirSync,readFileSync,writeFileSync,existsSync,renameSync} from 'node:fs'
import {join} from 'node:path'
import {hash,save,ensure,scan,safe,textFile} from '../workspace.mjs'
import {lease} from '../mission.mjs'
import {ResourceManager,describe} from '../resources/manager.mjs'
import {load} from '../resources/storage.mjs'
import {Team,moduleName} from './team.mjs'
import {intake,bundle} from './bundle.mjs'
import {validateSteps,prove,authorChecks} from './prove.mjs'
import {decide} from '../native/stop.mjs'
export function recipe(root){
 const buf=load(root,'ho2.product.json',60000)
 if(!buf)return {}
 const obj=JSON.parse(buf)
 const ids=Object.keys(obj.roles||{})
 ensure(ids.length<=12&&ids.every(id=>moduleName(id)&&typeof obj.roles[id]==='string'),'交付模块定义无效')
 if(obj.checks)validateSteps(obj.checks)
 return obj
}
export function evidence(html,runs){
 ensure(runs.length&&runs.every(r=>r.sha256===hash(html)&&r.passed&&r.actions.length>1&&r.actions.every(a=>a.ok)&&!r.issues.length&&r.shots.length>=2),'成品与通过验收的版本不一致')
}
export async function validate(team,input,checks,base,opts={}){
 const html=bundle(input,team),runs=[]
 for(const [i,steps] of checks.entries()){
  const dir=join(base,'check-'+i)
  team.note('浏览器 · 实测旅程 '+(i+1))
  const r=await prove(html,steps,dir,team.signal,opts)
  runs.push(r)
  if(!r.passed)return {html,runs,failed:r}
 }
 return {html,runs}
}
export async function diagnose(team,failed){
 const report=JSON.stringify({issues:failed.issues,actions:failed.actions.slice(-5)})
 const snippets=Object.entries(team.sources).map(([name,s])=>{
  const tokens=failed.issues.join(' ').match(/[a-zA-Z]\w{3,}/g)||[]
  const clues=s.split('\n').filter(x=>tokens.some(t=>x.includes(t))).slice(0,12).join('\n').slice(0,900)
  return name+': '+clues
 })
 const obj=await team.json('调试负责人 · 根据实测定位责任模块',
 'Diagnose browser failure. Output {"id":"exact job id","cause":"precise root cause and correction"} only. Never change tests or hardcode results. '+JSON.stringify(team.planData.jobs)+'\n'+snippets.join('\n')+'\n'+report,620,
 x=>ensure(moduleName(x.id)&&team.sources[x.id]&&typeof x.cause==='string','选择已实现的模块'))
 await team.repair(obj.id,obj.cause+'\nEvidence: '+report)
 return obj
}
export async function deliver(team,input,dir,{budget=4,opts={},extra=[],verifySource=()=>{},checks}={}){
 const {signal}=team
 const started=Date.now()
 await team.build()
 const generated=checks||await authorChecks(team)
 validateSteps(generated)
 const suites=[...extra,generated]
 save(join(dir,'journeys.json'),suites)
 const attempts=[]
 let stale=0,high=-1
 for(let i=0;i<=budget;i++){
  signal.throwIfAborted()
  const folder=join(dir,'attempt-'+i)
  const {html,runs,failed}=await validate(team,input,suites,folder,opts)
  const attempt={index:i,digest:hash(html),issues:failed?.issues||[]}
  const progress=runs.reduce((n,r)=>n+r.actions.filter(a=>a.ok).length,0)
  stale=progress>high?0:stale+1
  high=Math.max(progress,high)
  const cycle=!!failed&&attempts.some(a=>a.digest===attempt.digest)
  const remainingMs=1200000-(Date.now()-started)
  attempt.stop=decide({hard:!failed,cycle,stale,losses:i,limit:budget-i,
   remaining:{attempts:budget-i,ms:remainingMs},step:{attempts:1,ms:30000},reserve:{ms:15000}})
  attempts.push(attempt)
  save(join(dir,'attempts.json'),attempts)
  if(failed){
   writeFileSync(join(folder,'candidate.html'),html)
   if(attempt.stop.action==='blocked')throw Error('验收未通过，保留实测记录 · '+attempt.stop.why+' · '+failed.issues.join(' ').slice(0,250))
   const next=attempt.stop.action==='redirect'?{...failed,issues:[...failed.issues,'连续未改善，请换一条证据路径重新定位，勿重复上一次修改。']}:failed
   attempt.debug=await diagnose(team,next)
   continue
  }
  evidence(html,runs)
  const help=await team.ask('交付 · 编写上手指南','根据实际实现和测试写简短中文使用说明，不超过 250 字。首句双击 index.html。含操作、目标和已知限制，不夸大未证实的功能，不提供外部链接。纯文本。\n'+team.goal+'\n'+JSON.stringify(team.planData)+'\n'+JSON.stringify(suites),550)
  signal.throwIfAborted()
  const stage=join(folder,'package')
  mkdirSync(stage,{recursive:true})
  writeFileSync(join(stage,'index.html'),html,{flag:'wx'})
  writeFileSync(join(stage,'开始使用.txt'),help)
  const bytes=readFileSync(join(stage,'index.html'))
  evidence(bytes,runs)
  const report={entry:'index.html',sha256:hash(bytes),source:input.stamp,model:team.cfg.model,requests:team.log.length,tests:runs.map(r=>r.actions.length),attempts:attempts.length,help}
  save(join(stage,'验收.json'),report)
  verifySource()
  signal.throwIfAborted()
  const delivery=join(dir,'delivery')
  ensure(!existsSync(delivery),'交付目录已存在')
  renameSync(stage,delivery)
  return report
 }
}
export async function buildProduct(t,ticket,signal,dir,note){
 const root=ticket.cfg.path,release=lease(root)
 let team
 try{
  signal=AbortSignal.any([signal,AbortSignal.timeout(1200000)])
  t.engine='product';t.quality='unchecked';t.records=[]
  const log=msg=>{t.count=team?.log.length||0;note(t,'stage',msg)}
  log('交付目标 · 在独立目录制作离线网页')
  if(ticket.resourceMode!=='off'){
   const online=ticket.resourceMode==='online'&&!/离线|不联网|禁止联网|offline/i.test(ticket.question)
   const report=await new ResourceManager().sync(root,{online,signal,question:ticket.question})
   t.resources={...report,summary:describe(report)}
   if(t.resources.summary)log('共享资源 · '+t.resources.summary)
  }
  const design=recipe(root),input=intake(root)
  const docs=()=>scan(root,{namesOnly:true}).names.filter(n=>/^[^/]+\.md$/i.test(n)&&n!=='AGENTS.md').slice(0,5).map(n=>textFile(safe(root,n))).join('\n').slice(0,16000)
  const brief=docs()
  team=new Team({dir:join(dir,'team'),goal:ticket.prompt.slice(-6000),brief,source:input.source,design,cfg:ticket.cfg,note:log,signal})
  const report=await deliver(team,input,dir,{extra:design.checks?[design.checks]:[],verifySource:()=>{
   ensure(input.stamp===intake(root).stamp&&brief===docs()&&JSON.stringify(design)===JSON.stringify(recipe(root)),'原始输入已变化，暂停交付')
  }})
  t.product=report;t.count=team.log.length;t.answer=report.help;t.delivery=join(dir,'delivery')
  t.quality='passed';t.status='answered'
  log('可打开成品 · '+report.tests.reduce((a,b)=>a+b,0)+' 步浏览器验证')
 }catch(e){
  t.status=signal.aborted?'cancelled':'failed';t.quality='failed';t.error=e.message
  t.answer='未交付。'+e.message
 }finally{release()}
}
