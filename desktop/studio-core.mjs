import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {join,basename,isAbsolute,normalize} from 'node:path'
import {writeFileSync,mkdirSync,readFileSync,readdirSync,existsSync,statSync} from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'
import {save,ensure,hash} from './workspace.mjs'
import {models,health,isolated} from './runtime.mjs'

const fast='qwen4-35b-a3b-q4-seppia-dflash2-vision.json'
const read=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''))
const local=process.env.LOCALAPPDATA
const controller=join(local,'Q-set Studio','studio-controller.exe')
const settings=join(local,'com.stratastudio.desktop','settings.json')
const message=e=>String(e.message||e).slice(0,360)
const valid=p=>typeof p==='string'&&/^[a-z]:[\\/]/i.test(p)&&isAbsolute(p)&&existsSync(p)

export function library(preferred,source=settings){
 const config=read(source),dir=config.root,items=[]
 ensure(valid(dir),'找不到 Studio 模型库')
 for(const name of readdirSync(dir)){
  if(!/^[\w.-]+\.json$/i.test(name)||name.startsWith('.'))continue
  try{
   const path=join(dir,name)
   if(statSync(path).size>524288)continue
   const raw=readFileSync(path),cfg=JSON.parse(raw.toString('utf8').replace(/^\uFEFF/,''))
   if(cfg.studio_backend!=='qwen36'||cfg.studio_strata_launch||!cfg.model_name||!cfg.model_path)continue
   const missing=[cfg.exe,cfg.model_path,...(cfg.vision?[cfg.projector_path]:[])].some(p=>!valid(p))
   const preset=String(cfg.studio_qwen_preset||'')
   const reason=missing?'缺少本地文件':preset.startsWith('seppia-q3k')?'此预设需要 Studio 的独立缓存':''
   items.push({name,model:cfg.model_name,file:basename(cfg.model_path),modelPath:cfg.model_path,preset,vision:!!cfg.vision,context:cfg.context,reason,
    stamp:hash(raw)})
  }catch{}
 }
 const choices=items.filter(x=>!x.reason)
 const selected=[preferred||config.library_config||fast].find(n=>choices.some(x=>x.name===n))
 return {items,selected,dir,budgets:config.resource_budgets}
}
export function matchFile(path,items){
 ensure(typeof path==='string'&&/^[a-z]:[\\/].*\.gguf$/i.test(path),'请选择本机 GGUF 文件')
 const matches=items.filter(x=>!x.reason&&normalize(x.modelPath).toLowerCase()===normalize(path).toLowerCase()).map(x=>x.name)
 ensure(matches.length,'这个文件尚无 Studio 已验证配置。分片模型请选第一片，其他模型请先在 Studio 中关联。')
 return matches
}

// studio-controller uses UTF-8 JSON lines without request IDs. Only one RPC can be in flight.
export class StudioController{
 constructor(dir,notify=()=>{}){
  this.dir=dir;this.notify=notify
 }
 open(){
  const dir=this.dir
  mkdirSync(dir,{recursive:true})
  const env={...isolated(dir),LOCALAPPDATA:local,WINDIR:process.env.WINDIR,COMSPEC:process.env.COMSPEC,PATHEXT:process.env.PATHEXT,
   PYTHONDONTWRITEBYTECODE:'1',HF_HOME:join(dir,'hf'),XDG_CACHE_HOME:join(dir,'cache')}
  const proc=this.child=spawn(controller,['--data',dir],{env,cwd:dir,windowsHide:true,stdio:['pipe','pipe','pipe']})
  this.tail=''
  proc.stderr.setEncoding('utf8').on('data',x=>{this.tail=(this.tail+x).slice(-500)})
  proc.stdin.on('error',()=>{})
  proc.on('error',err=>{this.tail=message(err)})
  createInterface({input:proc.stdout}).on('line',line=>{
   const current=this.pending
   if(!current)return
   try{
    const res=JSON.parse(line)
    current(res.ok?null:Error(res.error||'Studio Core 请求失败'),res.result)
   }catch(e){current(e)}
  })
  this.exited=new Promise(resolve=>proc.once('close',()=>{
   this.child=null
   const msg=/already open|already running/i.test(this.tail)?'Studio 正占用控制器，请连接现有服务或先退出 Studio。':'Studio Core 已退出。'+this.tail.slice(-190)
   this.pending?.(Error(msg))
   resolve()
   this.notify(msg)
  }))
 }
 call(command,payload={}){
  ensure(this.child&&!this.pending,'控制器未连接或正在处理请求')
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{this.pending?.(Error('Studio Core 响应超时'));this.child?.kill()},20000)
   this.pending=(error,value)=>{
    clearTimeout(timer);this.pending=null
    if(error)reject(error);else resolve(value)
   }
   const settle=this.pending
   this.child.stdin.write(JSON.stringify({command,payload})+'\n',err=>{if(err&&this.pending===settle)settle(err)})
  })
 }
 async close(){
  const child=this.child
  if(!child)return
  child.stdin.end()
  const timer=setTimeout(()=>child.kill(),8000)
  try{await this.exited}finally{clearTimeout(timer)}
 }
}

export class StudioCore{
 constructor(data,onExit=()=>{}){
  this.dir=join(data,'studio-core')
  this.onExit=onExit
 }
 async start(name,report=()=>{},signal,stamp){
  ensure(!this.bridge,'已有受管实例')
  ensure(existsSync(controller),'未找到本机安装的 Studio Core')
  const {items,dir,budgets}=library(name)
  const item=items.find(x=>x.name===name&&!x.reason)
  ensure(item&&(!stamp||item.stamp===stamp),'本地配置已变更，请重新选择')
  const profile=readFileSync(join(dir,name)),receipt=read(join(dir,'.studio-install.json'))
  ensure(hash(profile)===item.stamp&&valid(receipt.python)&&valid(receipt.server)&&basename(receipt.server)==='qwen_server.py','Studio 模型安装信息不匹配')
  // Separate install/config paths prevent adoption of another controller's process.
  const install=join(this.dir,'profiles',item.stamp)
  mkdirSync(install,{recursive:true})
  save(join(install,'.studio-install.json'),receipt)
  // Preserve mtime_ns exactly. A JS Number cannot represent nanosecond precision.
  writeFileSync(join(install,name),profile)
  save(join(this.dir,'settings.json'),{root:install,library_config:name,resource_budgets:budgets||{gpu_gib:null,ram_gib:null}})
  const bridge=this.bridge=new StudioController(this.dir,reason=>{
   if(this.bridge===bridge){this.bridge=null;this.port=null;this.item=null;this.onExit(reason)}
  })
  try{
   signal?.throwIfAborted()
   bridge.open()
   const available=await bridge.call('installation')
   ensure(available?.configs?.some(x=>x.name===name&&x.available),'Studio 校验未通过，请在 Studio 中检查模型文件')
   signal?.throwIfAborted()
   let s=await bridge.call('start',{config:name,access:'local',auto_context:false})
   const end=Date.now()+240000
   let last=''
   while(Date.now()<end){
    signal?.throwIfAborted()
    if(s.state==='running'&&s.loaded){
     ensure(!s.adopted&&s.url==='http://127.0.0.1:'+s.port+'/v1','控制器未创建独立本地实例')
     const list=await models(s.port),info=await health(s.port,item.model)
     ensure(list.includes(item.model)&&info.capacity>0,'模型身份或容量校验失败')
     signal?.throwIfAborted()
     this.port=s.port;this.item=item;this.pid=s.pid
     return {ids:list,info,port:s.port,item}
    }
    ensure(s.state==='starting'||s.state==='running',s.message||'模型未能加载')
    if(last!==s.stage){last=s.stage;report(last)}
    await wait(400,undefined,{signal})
    s=await bridge.call('status')
   }
   throw Error('模型启动超时，已保留草稿')
  }catch(e){await this.stop();throw e}
 }
 async stop(){
  const bridge=this.bridge
  if(!bridge)return
  this.bridge=null;this.port=null;this.item=null
  if(!bridge.pending)try{await bridge.call('stop')}catch{}
  await bridge.close()
 }
}
