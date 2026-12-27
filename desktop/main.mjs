import {automatic,directLaunch} from './auto-desktop.mjs'
import {ModelHub,discoverModel} from './model-hub.mjs'
import {hardware} from './gguf.mjs'
import {recommend} from './recommend.mjs'
import {Advisors} from './advisors.mjs'
import {statfsSync} from 'node:fs'
import {matchFile} from './studio-core.mjs'
import {lease} from './mission.mjs'
import {ProjectFlow} from './project-flow.mjs'
import {Computer} from './computer.mjs'
import {exportIntent} from './export-plan.mjs'
import {paused,disableCapability,enableLearning,capability} from './evolution.mjs'
import {contract,needsEngineering,review,fromBrief} from './harness.mjs'
import {readFrames,saveFrames,visualCheck} from './experience.mjs'
import {engineeringIntent} from './escalation.mjs'
import {forgeIntent} from './product/forge-intent.mjs'
import {chain,threads} from './threads.mjs'
import {choice,sources,grounded,searchAnswer,checkSources,branch,updateShelf} from './workbench.mjs'
import {estimate,capacityOf} from './context.mjs'
import {findPapers,collection,metadata,importPaper} from './scholar.mjs'
import {ResearchDesk} from './research-desk.mjs'
import {hybrid} from './hybrid-rag.mjs'
import {limitPolicy} from './consumer.mjs'
import {exportThread} from './exports.mjs'
import {scanLines} from './references.mjs'
import {viaSDK} from './sdk.mjs'
import {contextMeter} from './studio.mjs'
import {planContext,preference,windows} from './context.mjs'
import {validateFile,decide,planFor,attachmentText,contextFor,preparedQuestion,revisionOf} from './integration.mjs'
import {hash,nodeTest} from './workspace.mjs'
import {health} from './runtime.mjs'
import {mkdirSync,readdirSync,existsSync,copyFileSync,writeFileSync,cpSync,rmSync} from 'node:fs'
import {join,basename,dirname,resolve} from 'node:path'
import {randomUUID} from 'node:crypto'
import {createInterface} from 'node:readline'
import {directory,read,json,save,ensure,changes,safe,signature,promote,snapshot,manifest,scan,textFile,diff,within} from './workspace.mjs'
import {check,evidence} from './checks.mjs'
import {converse} from './intent.mjs'
import {root,Runtime,models,cli,available} from './runtime.mjs'
import {brief} from './agent.mjs'
const data=directory(process.env.QSET_DATA),statePath=join(data,'state.json'),runs=join(data,'runs'),example=join(data,'文件名工具')
ensure(within(join(root,'../.qset-local'),data),'数据目录不受支持')
mkdirSync(runs,{recursive:true})
const runtime=new Runtime(data)
const experts=new Advisors(data)
process.stdin.on('close',()=>experts.cancel())
const makeProject=path=>({id:randomUUID(),name:basename(path),path,draft:'',memory:''})
if(!existsSync(example))cpSync(join(root,'sample'),example,{recursive:true})
const db=existsSync(statePath)?json(statePath):{projects:[makeProject(example)],port:8080,context:32768,preferred:''}
db.threads??={}
db.contextMode??='auto'
db.options??={thinking:'none',maxTokens:2048}
const invoice=join(data,'发票金额工具')
if(!existsSync(invoice))cpSync(join(root,'demo-invoice'),invoice,{recursive:true})
if(!db.projects.some(p=>p.path===invoice))db.projects.push(makeProject(invoice))
const board=join(data,'迭代看板')
if(!existsSync(board))cpSync(join(root,'demo-board'),board,{recursive:true})
if(!db.projects.some(p=>p.path===board))db.projects.push(makeProject(board))
const ledger=join(data,'入账工作台')
if(!existsSync(ledger))cpSync(join(root,'demo-ledger'),ledger,{recursive:true})
if(!db.projects.some(p=>p.path===ledger))db.projects.push(makeProject(ledger))
for(const [folder,name] of [['orders','订单明细'],['inventory','库存快照']]){
 const dest=join(data,name)
 if(!existsSync(dest))cpSync(join(root,'demo-'+folder),dest,{recursive:true})
 if(!db.projects.some(p=>p.path===dest))db.projects.push(makeProject(dest))
}
let info={}
const persist=()=>save(statePath,db)
const project=()=>db.projects[0]
const rows=new Map()
let lookupResults,searching=false
function register(t){
 for(const copy of t.branchHistory||[])rows.set(copy.id,copy)
 delete t.branchHistory
 rows.set(t.id,t)
}
const folder=t=>join(runs,t.id)
const meta=t=>join(folder(t),'meta.json')
const store=t=>save(meta(t),t)
for(const name of readdirSync(runs)){
 if(!/^[a-f0-9-]{36}$/.test(name))continue
 try{const t=json(join(runs,name,'meta.json'));if(t.id!==name)continue
 if(t.status==='running'){t.status='interrupted';t.error='上次退出时任务尚未结束，副本已保留。';store(t)}
 register(t)}catch{}
}
persist()
let active=null,loading=false,ids=[],selection='',lastError='',generation=0
let connectedPort=0,stage='',probing=false,waking,stopping=false
const hub=new ModelHub(data,reason=>{
 if(!loading){generation++;info={};choose([]);connectedPort=0;lastError=reason;broadcast()}
})
const endpoint=()=>runtime.port||hub.port||connectedPort||db.port
const send=message=>process.stdout.write(JSON.stringify(message)+'\n')
hub.store.send=send
const connection=()=>({...info,options:db.options,port:endpoint(),studioPort:db.port,owned:!!runtime.proc||hub.owned,managed:hub.item?.name,legacy:!!runtime.proc,stage,loading,stopping,autoLoad:db.autoLoad!==false,ids,selection,error:lastError,dsh:!!cli,context:preference(db)})
const tasks=()=>[...rows.values()].filter(t=>t.project===project().id).sort((a,b)=>b.start-a.start)
const flow=new ProjectFlow({data,send,notify:note,broadcast:()=>broadcast()})
const computer=new Computer({send,note})
const desk=new ResearchDesk({data,connection,experts,available:()=>!active&&!loading&&!waking&&!stopping&&!flow.owner&&!flow.opening&&!searching,emit:()=>send({event:'research'})})
const deskReady=hardware().then(hw=>{desk.hw=hw;desk.start()})
process.stdin.on('close',()=>desk.stop())
const all=()=>({engineering:flow.state(),project:project(),boardId:db.projects.find(p=>p.path===board)?.id,threads:threads(tasks(),db.threads).slice(0,150),example:project().path===example,projects:db.projects.map(p=>({id:p.id,name:p.name,path:p.path})),tasks:tasks().map(t=>({id:t.id,status:t.status,question:t.question.slice(0,90),start:t.start,mode:t.mode})).slice(0,100),busy:active?.id??'',connection:connection()})
const broadcast=()=>send({event:'state',value:all()})
function entry(id){
 const t=rows.get(id)
 ensure(t&&t.project===project().id,'任务不存在')
 return t
}
function choose(list,preferred){ids=list;selection=ids.includes(preferred)?preferred:ids[0]||''}
function applyService(hit){
 connectedPort=hit?.port||0
 info=hit&&hub.owned&&hub.port===hit.port&&hub.core===hub.llama?hub.llama.info:hit?.info||{}
 choose(hit?.ids||[],db.preferred)
 lastError=''
}
async function refresh(scan=false,quiet=false){
 if(waking||loading||stopping||probing&&quiet)return connection()
 const v=++generation,port=endpoint()
 const before=JSON.stringify(connection())
 probing=true
 try{
  let hit=await discoverModel(port,db.preferred,scan&&!runtime.proc&&!hub.owned)
  if(!hit&&port!==db.port&&!runtime.proc&&!hub.owned)hit=await discoverModel(db.port,db.preferred)
  if(v===generation){
   const problem=lastError
   applyService(hit)
   if(!hit&&quiet)lastError=problem
   if(!hit&&hub.owned)lastError='受管模型离线，请重新加载'
  }
 }catch(e){if(v===generation){applyService(null);lastError=e.message}}
 finally{if(v===generation)probing=false}
 if(v===generation&&(!quiet||before!==JSON.stringify(connection())))broadcast()
 return connection()
}
async function ensureModel(explicit){
 if(waking){
  ensure(!explicit,'正在加载模型')
  return waking
 }
 ensure(!desk.busy&&!active&&!loading&&!stopping&&!flow.opening,'请等待当前操作完成，后台任务可在研究工作台暂停')
 if(runtime.proc||flow.owner){
  ensure(!explicit,'请先结束当前工程或停止独立模型')
  await refresh()
  ensure(selection,'连接已断开，请结束当前工程后重新连接')
  return connection()
 }
 const generationAtStart=++generation
 probing=false
 const work=async()=>{
  const progress=text=>{stage=text;loading=true;broadcast()}
  try{
   if(!selection||explicit)progress('查找已运行的本地模型')
   const hit=await hub.acquire({port:endpoint(),preferred:db.preferred,name:explicit?.name||db.coreProfile,
    stamp:explicit?.stamp,explicit:!!explicit,auto:db.autoLoad!==false},progress)
   ensure(generationAtStart===generation,'连接已变化，请重新发送')
   applyService(hit)
   if(hit.item){
    db.coreProfile=hit.item.name
    db.preferred=hit.item.model
    persist()
   }
  }catch(e){
   if(!hub.port)applyService(null)
   lastError=e.message
   throw e
  }finally{
   loading=false;stage='';broadcast()
  }
  return connection()
 }
 waking=work()
 try{return await waking}finally{waking=null}
}
function idle(){ensure(!desk.busy&&!active&&!loading&&!stopping&&!waking&&!flow.opening,'请先等待当前操作完成或停止任务')}
function note(t,kind,text){
 t.events.push({kind,text,ms:Date.now()-t.start})
 store(t);send({event:'task',value:t})
}
function isDemo(t){return db.projects.find(p=>p.id===t.project)?.path===example}
function checkRun(t){
 const dir=folder(t),delta=changes(dir)
 const r=check(dir,{demo:isDemo(t),final:true,nativeTests:t.nativeTests})
 t.files=manifest(delta)
 t.checks=r
 return delta
}
function compareBase(t){
 const current=project().path,base=join(folder(t),'base')
 ensure(directory(current)===current,'项目路径已变化')
 const old=scan(base).names,now=scan(current).names
 ensure(JSON.stringify(old)===JSON.stringify(now)&&old.every(k=>read(safe(base,k))===read(safe(current,k))),'原项目已发生变化，请从最新项目重新执行任务')
}
function publish(dir,t){
 const delta=changes(dir)
 ensure(signature(delta)===t.checks.stamp,'交付版本已变化')
 const out=join(dir,'delivery')
 for(const x of delta){
  const dest=safeFolder(join(out,'files'),x.key)
  writeFileSync(dest,x.after)
 }
 save(join(out,'receipt.json'),{question:t.question,model:t.model,files:t.files,checks:t.checks,answer:t.answer})
 t.delivery=out
}
function safeFolder(d,k){const f=safe(d,k);mkdirSync(dirname(f),{recursive:true});return f}
async function runTask(t,p,signal,prior,history,config){
 const dir=folder(t)
 function allocate(snapshot={}){
  const plan=planContext(config,{mode:t.mode,question:t.question,attachment:t.attachment,history,memory:p.memory,selected:t.selected,bytes:snapshot.bytes,files:snapshot.names?.length})
  Object.assign(t,plan,{options:{...config.options,maxTokens:plan.maxTokens}})
  return plan.budget
 }
 try{
  if(t.workspaceMode==='search'){
   t.sources=sources(p.path,t,5100)
   t.answer=searchAnswer(t.sources);t.status='answered';return
  }
  if(t.mode==='chat'&&t.answer){t.status='answered';return}
  if(t.mode!=='test')ensure((await models(t.port)).includes(t.model),'模型已切换，请刷新连接')
  signal.throwIfAborted()
  if(t.mode==='chat'){
   const academic=t.workspaceMode==='scholar'
   const reading=academic||['plan','research'].includes(t.workspaceMode)
   let question=t.question
   if(reading){
    await deskReady
    const limit=Math.min(capacityOf(config),windows.includes(config.context)?config.context:Infinity)
    const policy=limitPolicy(desk.policy,limit)
    const free=policy.context-Math.min(policy.output,config.options.maxTokens)-estimate(question)-640
    ensure(free>=160,'上下文不足，请缩短问题或增大上下文')
    const allowance=Math.min(policy.evidence,Math.floor(free*.9))
    t.sources=academic?await hybrid(collection(data,t.project).read(),{...t,limit:Math.max(policy.papers,t.paperIds.length)},allowance,{folder:join(data,'scholar',t.project),policy,signal}):sources(p.path,t,allowance)
    if(t.workspaceMode!=='plan'&&!t.sources.items.length){
     t.answer=academic?'文献库没有匹配的可用正文或摘要。试试原文关键词、指定文献总结，或导入更多资料。':searchAnswer(t.sources);t.status='answered';return
    }
    question=grounded(t)
    const plan=planContext({...config,options:{...config.options,maxTokens:Math.min(policy.output,config.options.maxTokens)}},{mode:'chat',question,history:academic?[]:history})
    plan.budget=Math.min(plan.budget,policy.context)
    plan.historyBudget=Math.min(plan.historyBudget,Math.max(0,plan.budget-estimate(question)-plan.maxTokens-640))
    Object.assign(t,plan,{options:{...config.options,maxTokens:plan.maxTokens},attachmentLimit:undefined})
   }else{
    allocate()
    question+=attachmentText(t.attachment,t.attachmentLimit)
   }
   const chat=academic?[]:contextFor(history,t,t.budget).chat
   const result=await converse({...t,question},chat,signal,text=>{
    t.answer=text;send({event:'delta',value:{id:t.id,text}})
   })
   const {answer}=result
   signal.throwIfAborted()
   t.count=1
   if(answer!=='[[READ_PROJECT]]'){
    Object.assign(t,result);t.status='answered'
    if(reading)t.sourceWarning=checkSources(t)
    return
   }
   ensure(!t.workspaceMode,'此模式不运行工具，模型请求已拦截。')
   ensure(cli,'查看项目需要本机 DSH')
   t.mode='ask';t.answer=''
  }
  note(t,'stage',t.mode==='develop'?'准备隔离工作区':t.mode==='ask'?'只读查看项目':'在副本中运行测试')
  const snap=snapshot(p.path,dir),{names,skipped}=snap
  if(t.plan)ensure(JSON.stringify(names.filter(nodeTest))===JSON.stringify(t.plan.native),'项目测试列表已变，请重新核对计划')
  if(t.mode==='test'){
   t.checks=check(dir,{nativeTests:t.nativeTests})
   t.answer=evidence(t.checks)
   t.status='answered'
   return
  }
  if(prior){
    compareBase(prior)
    const from=t.restore?json(join(folder(prior),'checkpoint.json')):null
    if(from)ensure(signature(from.delta)===from.stamp,'检查点已损坏')
    for(const x of from?from.delta:changes(folder(prior)))writeFileSync(safeFolder(join(dir,'work'),x.key),x.after)
    if(from){
     const r=check(dir,{nativeTests:t.nativeTests})
     ensure(r.ok&&r.tests>0&&r.stamp===from.stamp,'检查点已失效，未继续执行')
    }
    note(t,'stage',from?'已在新副本恢复并复测检查点':'已从上次副本继续，保留故障证据')
  }
  const context=allocate(snap)
  const owner=history.at(-1)
  const stamp=revisionOf(dir,names)
  const sdkParent=t.mode==='ask'&&owner?.mode==='ask'&&owner.status==='answered'&&owner.engine==='sdk'&&owner.model===t.model&&owner.port===t.port&&owner.revision===stamp&&owner.sessionId
  let ownerDir=dir
  if(sdkParent&&rows.has(sdkParent)){
   const anchor=entry(sdkParent)
   if(anchor.mode==='ask'&&anchor.revision===stamp&&existsSync(join(folder(anchor),'sdk'))&&!changes(folder(anchor)).length)ownerDir=folder(anchor)
  }
  t.revision=stamp
  const recent=contextFor(history,t,context).recent
  const prompt=brief({question:preparedQuestion(t,names),mode:t.mode,names,memory:p.memory,recent:ownerDir===dir?recent:''})
  t.context={files:names.length,skipped,history:!!recent,memory:!!p.memory}
  note(t,'stage','已载入 '+names.length+' 个文件 · '+(t.mode==='ask'?'只读分析':'检查问题 → 修改副本 → 复测'))
  const result=await viaSDK({dir,ownerDir,sessionId:ownerDir===dir?t.id:sdkParent,port:t.port,model:t.model,context,options:t.options,nativeTests:t.nativeTests,mode:t.mode,prompt,signal,notify:(kind,text)=>note(t,kind,text)})
  Object.assign(t,result,{count:t.count+result.count})
  signal.throwIfAborted()
  if(result.reason!=='completed')note(t,'warn','会话停止 · '+result.reason)
  if(t.mode==='ask'){
   ensure(!changes(dir).length,'只读任务出现未授权变更')
   t.status=result.reason==='completed'&&result.answer?'answered':'failed'
   if(t.status==='failed')t.error='未取得完整回答，请重试。'
  }else{
   note(t,'stage','独立检查当前版本')
   const delta=checkRun(t)
   if(!delta.length){t.status='failed';t.error='未交付文件改动，可查看回答后继续。'}
   else if(!t.checks.ok){t.status='failed';t.error='仍有检查失败，原项目未改动。'}
   else{
    t.status=t.checks.tests?'ready':'review'
    publish(dir,t)
    note(t,'check',t.checks.tests?'验收通过 · 可审阅 '+delta.length+' 个文件':'未运行功能测试 · 请人工审阅')
   }
  }
 }catch(e){
  t.status=signal.aborted?'cancelled':'failed'
  t.error=signal.aborted?'已停止，原项目未改动。':e.message
  try{if(t.mode==='develop'&&existsSync(join(dir,'work')))t.files=manifest(changes(dir))}catch{}
 }finally{
  if(t.usage)t.meter=contextMeter(t.budget||t.capacity,t.usage)
  t.checkpoint=t.mode==='develop'&&existsSync(join(dir,'checkpoint.json'))
  t.end=Date.now();store(t);active=null
  send({event:'task',value:t});broadcast()
 }
}
let proposal
function prepare(a){
 const {question,selected,prior,replyTo,restore}=a
 const p=project()
 ensure(typeof question==='string'&&question.trim()&&question.length<=5000,'请输入 1–5000 字的任务')
 ensure(!active&&!flow.opening,'请先等待当前任务完成或停止任务')
 const attachment=validateFile(a.attachment)
 if(replyTo)entry(replyTo)
 const history=replyTo?chain(tasks(),replyTo):[]
 if(history.length){
  const meta=db.threads[history[0].id]
  ensure(!meta?.trashed,'请先恢复对话或新建任务')
  ensure(!tasks().some(t=>t.replyTo===replyTo),'此轮已有后续，请打开最新对话')
 }
 const kind=choice(a)
 if(kind!=='auto')ensure(a.project===p.id,'项目已变化，请重新选择')
 const {mode,answer=''}=kind==='auto'?decide(question,{selected,prior,attachment},history):{mode:'chat'}
 if(flow.owner&&mode!=='chat')throw Error('请使用已打开的完整工程，或先结束工程')
 if(!answer&&mode!=='test'&&kind!=='search'){
  ensure(selection&&!loading,'请先连接或启动本地模型，输入已保留。')
  if(mode!=='chat')ensure(cli,'查看或修改项目需要本机 DSH')
 }
 let old=mode==='develop'&&prior?entry(prior):null
 if(old)ensure(old.mode==='develop'&&['failed','interrupted','cancelled','ready','review'].includes(old.status),'此任务不能继续')
 if(selected&&mode!=='chat')safe(p.path,selected)
 const plan=planFor(mode,question,history,p.path)
 const key=hash(JSON.stringify([p.id,question,attachment,selected,prior,replyTo,restore,plan,selection]))
 return {p,attachment,history,mode,answer,old,plan,key}
}
async function engineeringPlan(a){
 await ensureModel()
 idle()
 if(a.replyTo)entry(a.replyTo)
 const history=a.replyTo?chain(tasks(),a.replyTo):[]
 if(history.length){
  ensure(!db.threads[history[0].id]?.trashed,'请先恢复对话')
  ensure(!tasks().some(t=>t.replyTo===a.replyTo),'请打开最新一轮')
 }
 return flow.propose(project(),connection(),a,history)
}
async function computerStart(a){
 idle();canSwitch()
 const question=String(a.question||'').trim(),p=project()
 ensure(question&&question.length<=5000&&a.project===p.id,'请输入任务并核对项目')
 if(a.replyTo){
  const history=chain(tasks(),entry(a.replyTo).id)
  ensure(!db.threads[history[0].id]?.trashed&&!tasks().some(t=>t.replyTo===a.replyTo),'请打开最新对话')
 }
 const targets=a.autoApps===true?null:computer.scope(a.windows??[{key:a.windowKey,readOnly:false}])
 const mode=a.approval??"ask"
 ensure(["ask","smart","auto"].includes(mode),"无效的确认策略")
 const simple=!targets&&directLaunch(question)
 if(!simple)await ensureModel()
 idle();canSwitch()
 ensure(p===project()&&(simple||selection),'项目或模型已变化，请重新选择')
 const ctrl=new AbortController(),id=randomUUID()
 const t={id,project:p.id,model:simple?'':selection,question,replyTo:a.replyTo,mode:'computer',approval:mode,autoApps:!targets,app:targets?targets.map(w=>w.target.app).join(' · '):'自动选择应用',status:'running',start:Date.now(),answer:'',events:[],count:0,actions:0,files:[]}
 const cfg={port:endpoint(),model:selection}
 p.last=id
 if(p.draft?.trim()===question)p.draft=''
 store(t);persist();rows.set(id,t)
 active={id,ctrl};broadcast()
 void (targets?computer.run(t,targets,cfg,a.image===true,ctrl.signal):automatic(computer,t,cfg,a.image===true,ctrl.signal,folder(t),p.path)).finally(()=>{
  t.end=Date.now();active=null;store(t);send({event:'task',value:t});broadcast()
 })
 return t
}
async function engineeringStart(a){
 idle()
 const p=project(),ticket=flow.consume(p,connection(),a)
 ensure(ticket.question,'请先描述任务')
 const id=randomUUID(),ctrl=new AbortController()
 const t={id,project:p.id,model:ticket.cfg.model,question:ticket.question,continued:ticket.continuing,mode:'engineering',status:'running',answer:'',start:Date.now(),events:[],count:0,files:[],replyTo:ticket.replyTo,attachment:ticket.attachment,...ticket.intake,capacity:info.capacity,engineWindow:ticket.cfg.context}
 p.last=id;p.draft='';store(t);persist();rows.set(id,t)
 active={id,ctrl};broadcast()
 const work=ticket.forge?import('./product/forge.mjs').then(m=>m.buildForge(t,ticket,ctrl.signal,folder(t),note)):ticket.product?import('./product/deliver.mjs').then(m=>m.buildProduct(t,ticket,ctrl.signal,folder(t),note)):flow.run(t,ticket,ctrl.signal,folder(t))
 void work.catch(e=>{t.status='failed';t.error=e.message}).finally(()=>{
  t.end=Date.now();active=null;store(t);send({event:'task',value:t});broadcast()
 })
 return t
}
function catalog(p){
 try{return scan(p.path,{namesOnly:true})}
 catch(e){
  if(!/400 个源文件|目录较大/.test(e.message))throw e
  return {names:[],large:true}
 }
}
function canSwitch(){ensure(!flow.owner&&!flow.opening,'请先结束完整工程，再切换项目或模型设置')}
async function preview(a){
 const kind=choice(a)
 if(kind!=='auto'){
  ensure(a.project===project().id,'项目已变化，请重新选择')
  if(kind!=='search')await ensureModel()
  return {mode:prepare(a).mode}
 }
 const prev=a.replyTo?entry(a.replyTo):null
 if(!a.prior&&!a.attachment&&a.question?.trim()&&!flow.owner&&forgeIntent(a.question,project().path))return engineeringPlan(a)
 if(!a.prior&&a.question?.trim()&&existsSync(join(project().path,'index.html'))&&(existsSync(join(project().path,'ho2.product.json'))||/离线成品|单文件网页|可直接打开|交付.{0,10}(游戏|网页|页面)|standalone html|offline html/i.test(a.question))&&contract(a.question).repair)return engineeringPlan(a)
 if(!a.prior&&a.question?.trim()&&(/(?:补齐|安装|恢复|复用|修复).{0,12}(?:依赖|three\.js)|(?:install|restore) dependencies/i.test(a.question)&&!/[?？]|如何|怎么|为什么|解释/.test(a.question)||engineeringIntent(a.question)||fromBrief(a.question)||
     (needsEngineering(a.question)&&decide(a.question,a,[]).mode==='develop')||
     (exportIntent(a.question)&&existsSync(join(project().path,'index.html'))&&decide(a.question,{...a,selected:'index.html'},[]).mode==='develop')||
     (prev?.mode==='engineering'&&!/^(?:hello|hi|你好|谢谢)[!！。 ]*$/i.test(a.question.trim()))||
     (project().large&&decide(a.question,a,[]).mode!=='chat')||
     (flow.owner&&decide(a.question,a,[]).mode!=='chat')||
     (existsSync(join(project().path,'qset.journey.json'))&&decide(a.question,a,[]).mode==='develop')||
     (project().path===board&&decide(a.question,a,[]).mode==='develop')))return engineeringPlan(a)
 const intent=decide(a.question,a,a.replyTo?chain(tasks(),a.replyTo):[])
 if(!intent.answer&&intent.mode!=='test')await ensureModel()
 const {mode,plan,key}=prepare(a)
 proposal=plan?{key,token:randomUUID()}:undefined
 return {mode,plan,token:proposal?.token}
}
function start(a){
 const {question,selected,replyTo,restore}=a
 const {p,attachment,history,mode,answer,old,plan,key}=prepare(a)
 if(plan)ensure(proposal?.key===key&&proposal.token===a.token,'请先核对执行计划')
 proposal=null
 const config=connection()
 const t={id:randomUUID(),project:p.id,port:endpoint(),model:answer||mode==='test'?'':selection,question:question.trim(),mode,start:Math.max(Date.now(),(history.at(-1)?.start||0)+1),status:'running',events:[],files:[],answer,count:0,prior:old?.id,replyTo:replyTo||undefined,selected,attachment,capacity:info.capacity,options:db.options,plan,nativeTests:!!plan?.native.length}
 t.restore=!!(old&&restore)
 if(choice(a)!=='auto')t.workspaceMode=choice(a)
 if(t.workspaceMode==='scholar'){
  ensure(a.paperIds===undefined||Array.isArray(a.paperIds)&&a.paperIds.length<=12&&a.paperIds.every(x=>/^[a-f0-9]{64}$/.test(x)),'请重新选择文献')
  t.paperIds=a.paperIds||[];t.digestAll=a.digestAll===true
 }
 if(t.workspaceMode==='search')t.model=''
 const ctrl=new AbortController()
 p.draft='';p.last=t.id;persist();store(t);rows.set(t.id,t)
 active={id:t.id,ctrl}
 broadcast()
 void runTask(t,p,ctrl.signal,old,history,config)
 return t
}
function viewThread(id){
 entry(id)
 const turns=chain(tasks(),id)
 const rootId=turns[0].id
 const meta=db.threads[rootId]||{}
 return {root:rootId,title:meta.title||turns[0].question.slice(0,60),pinned:!!meta.pinned,trashed:!!meta.trashed,turns}
}
async function handle(op,a){
 switch(op){
  case 'hello':return all()
  case 'research':{
   await deskReady
   ensure(a.project===project().id,'项目已切换')
   const result=desk.act(a.project,a)
   if(['add','resume'].includes(a.action))void desk.tick().catch(e=>console.error(e.message))
   return result
  }
  case 'literature':{
   const p=project()
   ensure(a.project===p.id,'当前项目已经变化')
   const library=collection(data,p.id)
   if(a.action==='search'){
    ensure(!searching,'已有检索正在进行')
    searching=true
    try{
     const {records,errors}=await findPapers(a)
     ensure(p===project(),'当前项目已经变化')
     lookupResults={project:p.id,records}
     return {records:records.map(metadata),errors}
    }finally{searching=false}
   }
   if(a.action==='save'){
    ensure(lookupResults?.project===p.id&&Array.isArray(a.ids)&&a.ids.length,'请先检索并选择文献')
    const chosen=lookupResults.records.filter(r=>a.ids.includes(r.id))
    ensure(chosen.length===a.ids.length,'检索结果已变，请重新选择')
    library.add(chosen)
   }else if(a.action==='import'){
    const doc=await importPaper(a)
    ensure(project()===p,'项目已变化')
    library.add([doc])
   }else if(a.action==='remove')library.remove(a.id)
   else if(a.action==='export')return library.export()
   else if(a.action==='list')return library.read().map(metadata)
   else throw Error('未知文献操作')
   return library.read().map(metadata)
  }
  case 'branch':{
   idle()
   const v=viewThread(a.id)
   ensure(!v.trashed,'请先恢复对话')
   const copies=branch(v.turns),last=copies.at(-1)
   store({...last,branchHistory:copies.slice(0,-1)})
   for(const t of copies)rows.set(t.id,t)
   db.threads[copies[0].id]={title:('分支 · '+v.title).slice(0,100)}
   project().last=last.id;persist();broadcast()
   return last.id
  }
  case 'shelf':{
   const p=project()
   ensure(p.id===a.project,'项目已变化')
   if(a.action){
    const next=updateShelf(db.shelves?.[p.id],a)
    db.shelves??={};db.shelves[p.id]=next;persist()
   }
   return db.shelves?.[p.id]||[]
  }
  case 'resourceStatus':
  case 'resourceSync':{
   const {ResourceManager}=await import('./resources/manager.mjs')
   const p=project()
   ensure(p.id===a.project,'当前项目已经变化')
   const manager=new ResourceManager()
   if(op==='resourceStatus')return manager.status(p.path)
   idle();canSwitch()
   const release=lease(manager.check(p.path))
   loading=true
   try{
    const report=await manager.sync(p.path,{online:a.online===true})
    return {...manager.status(p.path),report}
   }finally{release();loading=false;broadcast()}
  }
  case 'computerWindows':idle();canSwitch();return computer.list()
  case 'computerPractice':idle();canSwitch();return computer.practice()
  case 'computerStart':return computerStart(a)
  case 'computerDecision':return computer.decide(a)
  case 'capability':return {paused:paused(data),rule:capability(data)}
  case 'learning':
   idle()
   ensure(typeof a.enabled==='boolean','请选择启用或停用')
   if(a.enabled)enableLearning(data)
   else disableCapability(data)
   flow.ticket=null
   return true
  case 'journeyImage':{
   const t=entry(a.id)
   const shot=t.harness?.work?.runs?.[a.run]?.views?.[a.view]?.shot
   ensure(shot,'没有对应的验收图片')
   const {readShot}=await import('./journey.mjs')
   return 'data:image/jpeg;base64,'+readShot(folder(t),shot).toString('base64')
  }
  case 'engineeringPlan':return engineeringPlan(a)
  case 'reviewFrames':{
   const t=entry(a.id)
   return readFrames(folder(t),t.harness?.history?.at(a.index)?.frames)
  }
  case 'reviewVision':{
   idle()
   const t=entry(a.id)
   ensure(t.harness?.needs.visual&&t.status==='answered'&&selection&&flow.running.size===0,'需要已连接且空闲的本地模型和画面验收项')
   return {model:selection,text:await visualCheck({model:selection,port:endpoint()},a.images)}
  }
  case 'reviewEvidence':{
   idle()
   const t=entry(a.id)
   const next=structuredClone(t)
   review(next,a)
   if(a.kind==='visual'&&a.images?.length)next.harness.history.at(-1).frames=saveFrames(folder(t),a.images)
   const path=join(folder(t),'engineering.json')
   save(path,{...json(path),harness:next.harness})
   store(next);t.harness=next.harness
   flow.ticket=null;broadcast()
   return t
  }
  case 'engineeringStart':return engineeringStart(a)
  case 'engineeringReply':return flow.reply(a)
  case 'engineeringStop':idle();return flow.stop()
  case 'engineeringState':return flow.state()
  case 'search':{
   const path=project().path
   ensure(typeof a.q==='string'&&a.q.trim()&&a.q.length<=140,'请输入搜索内容')
   return scanLines(scan(path).names.map(key=>({key,text:read(safe(path,key))})),a.q)
  }
  case 'history':return threads(tasks(),db.threads,String(a.search||''),!!a.trash)
  case 'focus':{
   if(a.id&&viewThread(a.id).trashed)return false
   project().last=a.id||'';persist();return true
  }
  case 'thread':return viewThread(a.id)
  case 'manage':{
   idle()
   const {root:id}=viewThread(a.id)
   const m=db.threads[id]??={}
   if(a.action==='rename'){ensure(typeof a.title==='string'&&a.title.trim(),'标题不能为空');m.title=a.title.trim().slice(0,100)}
   else if(a.action==='pin')m.pinned=!m.pinned
   else if(a.action==='trash'){m.trashed=!m.trashed;if(m.trashed&&entry(a.id).id===project().last)project().last=''}
   else throw Error('未知操作')
   persist();broadcast();return true
  }
  case 'export':return exportThread(viewThread(a.id),a.format)
  case 'threadLink':{
   const v=viewThread(a.id)
   return {url:'qset-agent://thread/'+v.root,path:project().path}
  }
  case 'resolveThread':{
   const root=/^qset-agent:\/\/thread\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/?$/i.exec(String(a.url))?.[1].toLowerCase()
   const projectId=rows.get(root)?.project
   ensure(projectId&&db.projects.some(p=>p.id===projectId),'未找到本机对话，请检查链接')
   const trashed=!!db.threads[root]?.trashed
   const row=threads([...rows.values()].filter(t=>t.project===projectId),db.threads,'',trashed).find(t=>t.root===root)
   ensure(row,'对话链接无效')
   return {projectId,id:row.id,trashed}
  }
  case 'prepare':return preview(a)
  case 'catalog':{
   const p=project(),result=catalog(p)
   if(!!p.large!==!!result.large){p.large=!!result.large;persist();broadcast()}
   return result
  }
  case 'connect':return refresh(true)
  case 'library':return {...hub.catalog(db.coreProfile),legacy:available()}
  case 'advisorStatus':return experts.status(a.kind)
  case 'advisorAsk':return experts.ask(a)
  case 'advisorCancel':experts.cancel();return true
  case 'hardware':{
   const hw=await hardware(),disk=statfsSync(data),freeDisk=disk.bavail*disk.bsize
   return {...hw,freeDisk,recommended:recommend(hw,freeDisk)}
  }
  case 'modelSearch':return hub.store.search(a.repo)
  case 'modelDownload':{
   const name=await hub.store.download(a.token)
   if(a.configure===true){
    const item=hub.catalog(name).items.find(m=>m.name===name)
    if(item&&!item.reason){db.coreProfile=name;db.contextMode='auto';persist();broadcast()}
   }
   return name
  }
  case 'modelCancel':hub.store.cancel();return true
  case 'matchModel':return matchFile(a.path,hub.catalog(db.coreProfile).items)
  case 'loadProfile':{
   canSwitch();idle()
   ensure(typeof a.name==='string'&&a.name&&typeof a.stamp==='string'&&a.stamp,'请先选择模型配置')
   return ensureModel(a)
  }
  case 'cancelLoad':hub.cancel();return true
  case 'wake':return ensureModel()
  case 'settings':{canSwitch()
   idle()
   ensure(!runtime.proc,'请先停止独立模型')
   ensure(Number.isInteger(a.port)&&a.port>0&&a.port<65536,'无效端口')
   ensure(a.context==='auto'||windows.includes(a.context),'无效上下文')
   if(a.options){
    ensure(['none','low','medium','unlimited'].includes(a.options.thinking)&&[1024,2048,4096,8192,16384,32768,65536].includes(a.options.maxTokens),'无效推理参数')
    db.options={thinking:a.options.thinking,maxTokens:a.options.maxTokens}
   }
   if(typeof a.autoLoad==='boolean')db.autoLoad=a.autoLoad
   if(a.profile){
    ensure(hub.catalog(a.profile).items.some(x=>x.name===a.profile&&!x.reason),'所选模型不可用')
    db.coreProfile=a.profile
   }
   if(a.port!==db.port){ensure(!hub.owned,'请先停止受管模型');connectedPort=0}
   db.port=a.port;db.contextMode=a.context==='auto'?'auto':'manual'
   if(db.contextMode==='manual')db.context=a.context
   persist();choose([]);return refresh()
  }
  case 'model':canSwitch();idle();ensure(ids.includes(a.id),'模型不可用');selection=a.id;db.preferred=a.id;persist();info=await health(endpoint(),selection);broadcast();return true
  case 'launch':{canSwitch()
   idle();ensure(!hub.owned&&!selection,'请先断开现有模型');generation++;loading=true;broadcast()
   try{const id=await runtime.launch();choose([id],id);info={capacity:8192,backend:'Seppia'};lastError=''}
   finally{loading=false;broadcast()}
   return connection()
  }
  case 'shutdown':{
   canSwitch();idle()
   ensure(hub.owned||runtime.proc,'外部模型由原应用管理')
   stopping=true;generation++;broadcast()
   try{await hub.stop();await runtime.stop();applyService(null)}
   finally{stopping=false;broadcast()}
   return refresh()
  }
  case 'switch':{canSwitch()
   idle()
   let next=db.projects.find(p=>p.id===a.id)
   if(!next){
    const path=directory(a.path)
    ensure(!within(dirname(data),path)||path===example,'不能把内部数据目录作为项目')
    next=db.projects.find(p=>p.path.toLowerCase()===path.toLowerCase())||makeProject(path)
   }
   directory(next.path);next.large=!!catalog(next).large
   db.projects=[next,...db.projects.filter(x=>x!==next)]
   persist();broadcast();return all()
  }
  case 'remember':case 'draft':{
   const p=db.projects.find(x=>x.id===a.id);ensure(p,'项目不存在')
   p[op==='draft'?'draft':'memory']=String(a.text).slice(0,op==='draft'?5000:1400)
    if(op==='draft'&&a.workspaceMode!==undefined){
     p.workspaceMode=choice(a)
     p.paperIds=p.workspaceMode==='scholar'&&Array.isArray(a.paperIds)?a.paperIds.slice(0,12).filter(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)):[]
     p.digestAll=a.digestAll===true
    }
   persist();return true
  }
  case 'source':return textFile(safe(project().path,a.key))
  case 'task':{const t=entry(a.id);return {...t,checkpoint:existsSync(join(folder(t),'checkpoint.json'))}}
  case 'start':return start(a)
  case 'cancel':if(active?.id===a.id)active.ctrl.abort();return true
  case 'diff':{
    const t=entry(a.id),d=changes(folder(t)).find(x=>x.key===a.key)
    ensure(d,'没有此差异')
    return diff(d.before,d.after)
  }
  case 'apply':case 'undo':{canSwitch()
   idle()
   const t=entry(a.id),dir=folder(t),undo=op==='undo'
   ensure(undo?t.status==='applied':['ready','review','undone'].includes(t.status),'当前任务状态不允许此操作')
   const delta=changes(dir)
   if(!undo){
     compareBase(t)
     const verify=check(dir,{demo:isDemo(t),final:true,nativeTests:t.nativeTests})
     ensure(verify.ok&&verify.stamp===t.checks.stamp,'复测失败或版本已变化')
   }
   promote(project().path,delta,t.checks.stamp,undo)
   t.status=undo?'undone':'applied'
   note(t,'stage',undo?'已撤销应用，恢复原文件':'已应用至原项目')
   broadcast();return t
  }
  default:throw Error('未知操作')
 }
}
// Watch connection identity, without loading weights or scanning processes on a timer.
const watch=setInterval(()=>{
 if(!waking&&!active&&!flow.opening&&!loading&&!stopping&&!probing)void refresh(false,true)
},5000)
watch.unref()
createInterface({input:process.stdin}).on('line',async line=>{
 let id
 try{
  const msg=JSON.parse(line)
  id=msg.id
  send({id,result:await handle(msg.op,msg.args||{})})
 }catch(e){send({id,error:e.message||String(e)})}
}).on('close',async()=>{clearInterval(watch);active?.ctrl.abort();await flow.host.stop();await hub.stop();await runtime.stop();process.exit()})
