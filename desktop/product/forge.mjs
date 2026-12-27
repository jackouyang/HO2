// Desktop entry for the Forge engine: plan, build, repair by evidence, review by sight,
// then verify the exact single file that the user opens.
import {mkdirSync,writeFileSync,readFileSync,cpSync,existsSync,renameSync} from 'node:fs'
import {join} from 'node:path'
import {ensure,hash,save,safe,textFile} from '../workspace.mjs'
import {lease} from '../mission.mjs'
import {verifiedBrowserFile} from '../resources/three.mjs'
import {load,sharedRoot} from '../resources/storage.mjs'
import {Forge,Model,single,gather,cost} from '../native/forge.mjs'
import {observe} from '../native/observe.mjs'
import {forgeIntent} from './forge-intent.mjs'
import {Allowance,defaults,capabilities,finishBuild} from '../native/forge-control.mjs'
const wall=defaults.ms
export function library(root){
 for(const k of ['lib/three.module.js','vendor/three.module.min.js','vendor/three.module.js','lib/three.module.min.js']){
  let data=null
  try{data=verifiedBrowserFile(root,k)}catch{}
  if(data&&data.includes('"170"'))return data
 }
 const data=load(sharedRoot,'Libraries/three/0.170.0/three.module.min.js',1200000)
 ensure(data&&hash(data)==='08fd7545d13d2c7fb65ab691530a802dafefd638596501854f267d0fb13c39e7','没有找到已校验的 Three.js r170，请先在共享资源中准备')
 return data
}
export async function deliverForge(engine,best,dir,{credit='',stamp}){
 const stage=join(dir,'stage');mkdirSync(stage,{recursive:true})
 const html=single(engine.root,credit)
 writeFileSync(join(stage,'index.html'),html)
 engine.note('验收 · 实测最终单文件成品')
 const r=await observe(stage,{dir:engine.shots,tag:'final',checks:engine.checks,signal:engine.signal})
 const issues=gather(r),open=issues.filter(x=>x.weight>=5)
 const files=join(stage,'project');cpSync(engine.root,files,{recursive:true})
 const report={entry:'index.html',sha256:hash(readFileSync(join(stage,'index.html'))),source:stamp,model:engine.model.model,requests:engine.model.usage.calls,output:engine.model.usage.output,passedChecks:r.checks.filter(c=>c.ok).length,totalChecks:r.checks.length,tests:r.checks.map(()=>1),cost:cost(issues),open:issues.map(x=>x.text.slice(0,300)),frame:r.speed&&{p50:r.speed.p50,p95:r.speed.p95}}
 report.vision=engine.model.images?'images':'metrics-only'
 report.charged=engine.model.usage.charged
 report.partial=open.length>0||!r.checks.length
 report.help='双击 index.html 打开。需要支持 WebGL2 的 Chrome 或 Edge。project 文件夹是可继续修改的源码。\n\n玩法检查通过 '+report.passedChecks+'/'+report.totalChecks+'。'+(issues.length?'\n仍存在的问题\n'+issues.map(x=>'- '+x.text.slice(0,160)).join('\n'):'未发现剩余问题。')+'\n\n画面和手感仍需要你亲自试玩判断。'
 if(!engine.model.images)report.help+='\n当前模型未启用图片输入，仅完成浏览器指标检查，未进行模型看图评审。'
 writeFileSync(join(stage,'开始使用.txt'),report.help)
 save(join(stage,'验收.json'),report)
 const out=join(dir,'delivery')
 ensure(!existsSync(out),'交付目录已存在')
 renameSync(stage,out)
 return report
}
export async function buildForge(t,ticket,signal,dir,note){
 const root=ticket.cfg.path,release=lease(root)
 let model
 try{
  const budget=new Allowance()
  signal=AbortSignal.any([signal,AbortSignal.timeout(wall)])
  t.engine='product';t.quality='unchecked';t.records=[]
  const intent=forgeIntent(ticket.question,root);ensure(intent,'项目内容已变化，请重新发起任务')
  const docs=()=>intent.briefs.map(n=>textFile(safe(root,n))).join('\n\n')
  const brief=docs(),work=join(dir,'forge'),build=join(work,'build')
  mkdirSync(join(build,'lib'),{recursive:true})
  writeFileSync(join(build,'lib/three.module.js'),library(root))
  const support=await capabilities(ticket.cfg.port,ticket.cfg.model,signal)
  model=new Model({budget,images:support.images,port:ticket.cfg.port,model:ticket.cfg.model,signal,log:o=>{t.count=model.usage.calls;save(join(work,'usage.json'),model.usage)}})
  const engine=new Forge({root:build,dir:work,model,signal,goal:ticket.question+(brief?'\n\n需求文档\n'+brief:''),note:s=>note(t,'stage',s)})
  await engine.plan();await engine.build();await engine.author()
  let best=await engine.look('base')
  best=await finishBuild(engine,best)
  ensure(brief===docs(),'需求文档在制作期间被修改，暂停交付')
  if(best.issues.length)engine.handoff(best)
  const report=await deliverForge(engine,best,dir,{stamp:hash(brief)})
  t.product=report;t.answer=report.help;t.delivery=join(dir,'delivery')
  t.quality=report.partial?'failed':'passed';t.status='answered';t.count=model.usage.calls
  note(t,'stage',(report.partial?'可运行，但仍有未通过项':'成品已就绪')+' · 玩法检查 '+report.passedChecks+'/'+report.totalChecks)
 }catch(e){
  t.status=signal.aborted?'cancelled':'failed';t.quality='failed';t.error=e.message;t.answer='未交付。'+e.message;t.count=model?.usage.calls||0
 }finally{release()}
}
