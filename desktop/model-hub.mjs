import {connect} from 'node:net'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {join} from 'node:path'
import {models,health} from './runtime.mjs'
import {ensure} from './workspace.mjs'
import {library,StudioCore} from './studio-core.mjs'
import {stageLabel,profileLabel} from './core-labels.mjs'
import {LlamaCore,ModelStore} from './gguf.mjs'

// Fast loopback connect off the input path. No HTTP request to arbitrary LAN hosts.
function listening(port){
 return new Promise(resolve=>{
  const s=connect({host:'127.0.0.1',port})
  function end(ok){s.destroy();resolve(ok)}
  s.setTimeout(260,()=>end(false))
  s.once('error',()=>end(false))
  s.once('connect',()=>end(true))
 })
}
// Only consult the known Studio adapter's own --port argument on a miss.
// Never forward command lines, keys or environment variables to the renderer.
async function studioPorts(){
 const cmd=String.raw`Get-CimInstance Win32_Process -Filter "Name='python.exe' OR Name='pythonw.exe'" | ForEach-Object {if($_.CommandLine -match '(?i)[\\/]qwen_server\.py"?\s.+?--port(?:=|\s+)(\d{1,5})\b'){$Matches[1]}}`
 try{
  const {stdout}=await promisify(execFile)(join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),['-NoProfile','-NonInteractive','-Command',cmd],{windowsHide:true,timeout:3500})
  return stdout.split(/\s+/).map(Number).filter(n=>n>0&&n<65536)
 }catch{return []}
}
export async function discoverModel(port,preferred,scan=false){
 const probe=async p=>{
  if(!await listening(p))return null
  try{
   const ids=await models(p),id=ids.includes(preferred)?preferred:ids[0]
   const info=await health(p,id)
   if(info.offline)return null
   return {port:p,ids,info}
  }catch{return null}
 }
 let hit=await probe(port)
 if(!hit&&scan){
  const ports=await studioPorts()
  for(const p of new Set(ports)){
   hit=await probe(p)
   if(hit)return hit
  }
  ensure(!ports.length,'Studio 正在加载或切换模型，请稍后重试。')
 }
 return hit
}
export function catalogOf(preferred){
 try{
  const {items,selected}=library(preferred)
  return {selected,items:items.map(x=>({...x,label:profileLabel(x)}))}
 }catch{return {selected:'',items:[]}}
}
export class ModelHub{
 constructor(data,onExit,core=new StudioCore(data,onExit),find=discoverModel,catalog=catalogOf){
  this.core=core;this.studio=core;this.find=find
  if(typeof data==='string'){
   this.store=new ModelStore(data)
   this.llama=new LlamaCore(data,onExit)
  }
  this.catalog=name=>{
   const base=catalog(name)
   if(!this.store)return base
   const other=this.store.catalog()
   return {selected:other.some(x=>x.name===name)?name:base.selected,items:[...base.items,...other]}
  }
 }
 get owned(){return !!this.core.bridge}
 get port(){return this.core.port}
 get item(){return this.core.item}
 acquire(request,progress){
  if(this.pending)return this.pending
  this.ctrl=new AbortController()
  const signal=this.ctrl.signal
  this.pending=this.run(request,progress,signal).finally(()=>{this.pending=null;this.ctrl=null})
  return this.pending
 }
 async run({port,preferred,name,stamp,explicit,auto},progress,signal){
  const hit=await this.find(this.port||port,preferred,!this.owned)
  signal.throwIfAborted()
  if(hit){
   if(!explicit||this.owned&&name&&this.item?.name===name&&(!stamp||stamp===this.item.stamp))return hit
   ensure(this.owned,'正在复用其他应用的模型。请在原应用中切换或停止，Agent 不会接管。')
  }
  ensure(explicit||auto,'本地模型未连接。请在模型面板中加载，或开启按需加载。')
  const catalog=this.catalog(name)
  const item=catalog.items.find(x=>x.name===(name||catalog.selected)&&!x.reason)
  ensure(item&&(!stamp||item.stamp===stamp),'未找到可用的指定配置，请在本地模型中重新选择。')
  if(this.owned)await this.core.stop()
  signal.throwIfAborted()
  progress('准备 '+item.label)
  if(this.llama&&item.name.startsWith('gguf:')){
   this.core=this.llama
   return this.llama.start(item,progress,signal)
  }
  this.core=this.studio
  return this.core.start(item.name,s=>progress(stageLabel(s)),signal,item.stamp)
 }
 cancel(){this.ctrl?.abort(Error('已取消加载，草稿已保留'))}
 async stop(){this.store?.cancel();this.cancel();await this.pending?.catch(()=>{});await this.core.stop()}
}
