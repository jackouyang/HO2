import {randomUUID} from 'node:crypto'
import {existsSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {ensure,json,save} from './workspace.mjs'
import {builtins,plugin,conduct} from './research.mjs'
import {encoderReady} from './hybrid-rag.mjs'
import {consumer} from './consumer.mjs'

function day(t){const d=new Date(t);return [d.getFullYear(),d.getMonth()+1,d.getDate()].join('-')}
export function nextDaily(after,time){
 ensure(/^([01]\d|2[0-3]):[0-5]\d$/.test(time),'请选择有效的本地时间')
 const d=new Date(after)
 d.setHours(...time.split(':').map(Number),0,0)
 if(+d<=after)d.setDate(d.getDate()+1)
 return +d
}
function conditions(a){
 const kind=a.kind||'research',topic=a.topic?.trim()
 const online=['research','fulltext'].includes(kind)
 ensure(online||['library','chat','index'].includes(kind),'无效的任务类型')
 ensure(typeof topic==='string'&&topic.length&&topic.length<=(online?220:900),'请输入任务，公开检索最多 220 字，本地任务最多 900 字')
 ensure(!a.from||Number.isInteger(a.from)&&a.from>=1000&&a.from<=new Date().getFullYear()+1,'年份无效')
 if(online)ensure(a.online===true,'联网研究需要明确允许公开检索词')
 if(kind==='fulltext')ensure(a.download===true,'需要允许获取开放 PDF')
 if(a.advisor)ensure(kind==='research'&&['codex','claude'].includes(a.advisor)&&a.authorize===true,'未授权自动顾问')
 return {kind,topic,from:a.from||null,advisor:a.advisor||null}
}
export class ResearchDesk{
 constructor({data,connection,available=()=>true,experts,runner=conduct,now=Date.now,hw={},emit=()=>{}}){
  Object.assign(this,{data,connection,available,experts,runner,now,hw,emit})
  this.file=join(data,'research-v14.json')
  this.db=existsSync(this.file)?json(this.file):{jobs:[],skills:[],preset:'auto',remote:[],maxDaily:1,maxChars:6000}
  for(const j of this.db.jobs)if(j.status==='running'){
   j.status='paused';j.step='上次意外退出，请从检索记录继续'
  }
  this.sync()
 }
 sync(){save(this.file,this.db);this.emit()}
 get busy(){return !!this.current}
 get policy(){return consumer(this.hw,this.db.preset)}
 dir(j){return join(this.data,'research',j.project,j.id)}
 list(project){
  const {jobs,skills,remote,preset,maxDaily,maxChars}=this.db
  return {jobs:jobs.filter(j=>j.project===project).slice().reverse(),skills:[...builtins,...skills.filter(p=>p.project===project)],preset,policy:this.policy,encoder:encoderReady(),maxDaily,maxChars,used:remote.filter(e=>e.day===day(this.now())).length,active:this.current?.job.id||null}
 }
 start(){if(!this.timer){this.timer=setInterval(()=>void this.tick().catch(e=>console.error('Research queue:',e.message)),9000);this.timer.unref()}}
 stop(){
  clearInterval(this.timer);this.timer=null
  if(this.current){
   this.current.job.status='paused';this.current.job.step='退出时已暂停'
   this.sync();this.current.ctrl.abort()
  }
 }
 act(project,a){
  const db=this.db,now=this.now()
  const j=db.jobs.find(j=>j.project===project&&j.id===a.id)
  if(a.action==='list')return this.list(project)
  if(a.action==='settings'){
   ensure(['auto','balanced','v8','v12','m16'].includes(a.preset),'请选择设备模式')
   ensure(Number.isInteger(a.maxDaily)&&a.maxDaily>=0&&a.maxDaily<=5&&Number.isInteger(a.maxChars)&&a.maxChars>=1000&&a.maxChars<=12000,'复核限制无效')
   Object.assign(db,{preset:a.preset,maxDaily:a.maxDaily,maxChars:a.maxChars})
  }else if(a.action==='install'){
   const skill=plugin(a.manifest)
   ensure(!db.skills.some(p=>p.project===project&&p.id===skill.id),'已安装同名插件')
   ensure(db.skills.length<120,'插件数量过多')
   db.skills.push({...skill,project,disabled:false})
  }else if(['toggle','uninstall'].includes(a.action)){
   const skill=db.skills.find(p=>p.project===project&&p.id===a.id)
   ensure(skill,'未找到项目插件')
   if(a.action==='uninstall')db.skills.splice(db.skills.indexOf(skill),1)
   else skill.disabled=!skill.disabled
   if(skill.disabled||a.action==='uninstall')for(const item of db.jobs)if(item.project===project&&item.skill.id===skill.id){
    item.daily=null
    if(item.status==='waiting'){item.status='paused';item.step='插件已停用'}
   }
  }else if(a.action==='add'){
   const args=conditions(a)
   const skill=a.skill==='plain'&&args.kind==='chat'?{id:'plain',name:'本地文字任务',format:''}:this.list(project).skills.find(s=>s.id===(a.skill||'review')&&!s.disabled)
   ensure(skill&&(!skill.kind||skill.kind==='chat'&&args.kind==='chat'||skill.kind==='research'&&args.kind!=='chat'),'技能与任务不匹配')
   if(args.kind==='fulltext')ensure(!skill.provider||skill.provider==='OpenAlex','全文研究需要 OpenAlex')
   ensure(db.jobs.length<500,'任务过多，请先移除已结束的任务')
   const due=a.daily?nextDaily(now,a.daily):a.due??now
   ensure(Number.isSafeInteger(due)&&due>now-60000&&due-now<366*86400000,'请核对执行时间')
   db.jobs.push({...args,project,skill:structuredClone(skill),id:randomUUID(),due,daily:a.daily||null,status:'waiting',step:'等待本机模型空闲',created:now,scheduled:due>now+1000})
  }else{
   ensure(j,'任务已不存在')
   if(a.action==='publication'){
    ensure(j.status==='done'&&j.kind==='fulltext'&&['report.html','report.md','report.bib','report.pdf'].includes(a.file),'未找到出版文件')
    ensure(json(join(this.dir(j),'report.json')).files?.includes(a.file),'未生成该格式')
    return readFileSync(join(this.dir(j),a.file)).toString('base64')
   }
   if(a.action==='report'){
    ensure(j.status==='done','尚无报告')
    return {...json(join(this.dir(j),'report.json')),path:join(this.dir(j),'report.md')}
   }
   if(a.action==='pause'||a.action==='cancel'){
    ensure(['waiting','running','paused','failed'].includes(j.status),'任务已经结束')
    j.status=a.action==='pause'?'paused':'cancelled';j.step=j.status==='paused'?'已暂停':'已取消'
    if(j.status==='cancelled')j.daily=null
    if(j===this.current?.job)this.current.ctrl.abort()
   }else if(a.action==='resume'){
    ensure(['paused','failed'].includes(j.status)&&this.current?.job!==j,'请等待任务停止')
    if(j.skill.kind)ensure(db.skills.some(p=>p.project===project&&p.id===j.skill.id&&!p.disabled),'插件已停用')
    j.status='waiting';j.due=now;j.scheduled=false;j.step='等待继续'
   }else if(a.action==='remove'){
    ensure(j.status!=='running'&&this.current?.job!==j,'请先停止任务')
    db.jobs.splice(db.jobs.indexOf(j),1)
   }else throw Error('未知工作台操作')
  }
  this.sync()
  return this.list(project)
 }
 async review(job,text,signal){
  const db=this.db,stamp=day(this.now())
  if(!job.advisor||job.kind!=='research'||!this.experts)return {reason:'未启用顾问'}
  if(db.remote.some(r=>r.id===job.id)||db.remote.filter(r=>r.day===stamp).length>=db.maxDaily)return {reason:'今日或本任务额度已用完'}
  if(text.length>db.maxChars)return {reason:'材料超过外发字符限额'}
  signal.throwIfAborted()
  const row={id:job.id,day:stamp,kind:job.advisor,chars:text.length,at:this.now()}
  db.remote.push(row);this.sync()
  const r=await this.experts.ask({kind:job.advisor,text,approved:true,signal})
  row.usage=r.usage
  this.sync()
  return {...r,kind:job.advisor}
 }
 async tick(){
  if(this.busy||!this.available())return
  const now=this.now()
  const ready=this.db.jobs.filter(j=>j.status==='waiting'&&j.due<=now).sort((a,b)=>a.due-b.due)
  let job=ready[0]
  if(!job)return
  if(job.scheduled&&now-job.due>3600000){
   if(job.daily){job.due=nextDaily(now,job.daily);job.step='错过时间，顺延下一次'}
   else{job.status='paused';job.step='错过执行时间，请手动继续'}
   this.sync();return
  }
  const connection=this.connection()||{}
  if(!connection.selection&&job.kind!=='index'){
   if(job.step!=='等待已连接的本地模型'){job.step='等待已连接的本地模型';this.sync()}
   job=ready.find(j=>j.kind==='index'&&(!j.scheduled||now-j.due<=3600000))
   if(!job)return
  }
  const ctrl=new AbortController()
  this.current={job,ctrl}
  job.status='running';job.step='启动中';job.started=now;job.model=connection.selection;this.sync()
  try{
   const result=await this.runner(job,{folder:this.dir(job),data:this.data,policy:this.policy,connection,signal:ctrl.signal,
    progress:msg=>{if(!ctrl.signal.aborted){job.step=msg;this.sync()}},review:(...args)=>this.review(...args)})
   ctrl.signal.throwIfAborted()
   job.status='done';job.step=result.log.at(-1)||'完成';job.ended=this.now();job.meter=result.meter
   if(job.daily&&this.db.jobs.length<500){
    const {topic,kind,project,skill,from,advisor,daily}=job
    this.db.jobs.push({topic,kind,project,skill,from,advisor,daily,id:randomUUID(),created:this.now(),due:nextDaily(this.now(),daily),status:'waiting',scheduled:true,step:'等待定时任务'})
    job.daily=null
   }
  }catch(e){
   if(!ctrl.signal.aborted){job.status='failed';job.step=e.message.slice(0,400)}
  }finally{
   this.current=null;this.sync()
  }
 }
}
