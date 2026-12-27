import {spawn,spawnSync} from 'node:child_process'
import {join,delimiter,dirname} from 'node:path'
import {readFileSync,existsSync,mkdirSync,mkdtempSync,rmSync,statSync} from 'node:fs'
import {createServer} from 'node:net'
import {setTimeout as wait} from 'node:timers/promises'
import {ensure,hash,json} from './workspace.mjs'
export const root=import.meta.dirname
export const cli=[dirname(process.execPath),...process.env.PATH.split(delimiter)].map(p=>join(p,'node_modules/@deepseek-ai/dsh')).find(p=>existsSync(join(p,'lib/bin.js')))
export function isolated(dir){
 return {SystemRoot:process.env.SystemRoot,PATH:process.env.PATH,USERPROFILE:dir,APPDATA:dir,LOCALAPPDATA:dir,HOME:dir,TEMP:dir,TMP:dir,CUDA_CACHE_PATH:join(dir,'cuda'),XDG_CACHE_HOME:dir}
}
export async function models(port){
 ensure(Number.isInteger(port)&&port>0&&port<65536,'无效端口')
 const r=await fetch('http://127.0.0.1:'+port+'/v1/models',{signal:AbortSignal.timeout(1800),redirect:'error'})
 ensure(r.ok,'本地服务未就绪 · HTTP '+r.status)
 const ids=(await r.json()).data.map(x=>x.id).filter(x=>typeof x==='string'&&x.length>0&&x.length<180)
 ensure(ids.length,'服务尚未加载模型')
 return ids
}
export async function health(port,model){
 try{
  ensure(Number.isInteger(port)&&port>0&&port<65536,'无效端口')
  const r=await fetch('http://127.0.0.1:'+port+'/health',{signal:AbortSignal.timeout(1000),redirect:'error'})
  if(!r.ok)return {}
  const h=await r.json()
  if(h.model!==model)return {}
  if(h.loaded===false)return {offline:true}
  if(!Number.isSafeInteger(h.max_context)||h.max_context<1){
   // Standalone Seppia advertises capacity with the model, not on /health.
   const list=await fetch('http://127.0.0.1:'+port+'/v1/models',{signal:AbortSignal.timeout(1000),redirect:'error'})
   if(!list.ok)return {}
   const item=(await list.json()).data.find(x=>x.id===model)
   if(!Number.isSafeInteger(item?.max_model_len)||item.max_model_len<1)return {}
   return {capacity:item.max_model_len,backend:item.owned_by==='seppia'?'Seppia':'Studio'}
  }
  return {capacity:h.max_context,backend:h.backend==='seppia'?'Seppia':'Studio'}
 }catch{return {}}
}
function preset(){
 const install=json(join(process.env.LOCALAPPDATA,'com.stratastudio.desktop/settings.json')).root
 return json(join(install,'qwen4-35b-a3b-gsq-rco-q3-k.json'))
}
export function available(){
 try{const p=preset();return existsSync(p.exe)&&existsSync(p.model_path)}catch{return false}
}
export class Runtime{
 constructor(data){this.home=data}
 async launch(){
  ensure(!this.proc&&available(),'独立运行配置不可用。可在 Studio 加载模型后连接。')
  const p=preset(),ref=json(join(root,'support/legacy.json'))
  ensure(ref.binaryHash===hash(readFileSync(p.exe))&&ref.model===p.model_name&&p.runtime_version===ref.runtime,'本机运行时已更换，请使用 Studio 启动')
  for(const f of ref.shards)ensure(statSync(join(p.model_path,'..',f.file)).size===f.bytes,'模型分片不匹配')
  const gpu=spawnSync('nvidia-smi.exe',['--query-gpu=memory.free,utilization.gpu','--format=csv,noheader,nounits'],{encoding:'utf8',timeout:3000,windowsHide:true})
  const [free,usage]=(gpu.stdout||'').trim().split(',').map(Number)
  ensure(free>20000&&usage<40,'GPU 正忙，未启动独立模型。可连接已有 Studio 服务。')
  const port=await new Promise((ok,no)=>{const server=createServer().once('error',no);server.listen(0,'127.0.0.1',()=>{const n=server.address().port;server.close(()=>ok(n))})})
  const home=mkdtempSync(join(this.home,'runtime-'))
  const args=['serve',p.model_path,'--model-id',p.model_name,'--ctx','8192','--quant','kv=seal2','--no-vision','--drafter','none','--embed-host','--max-batch','1','--vram-budget','13gib','--kv-host-budget','off','--kv-disk','off','--no-qcache','--host','127.0.0.1','--port',String(port),'--zdr']
  const child=spawn(p.exe,args,{cwd:home,env:isolated(home),stdio:'ignore',windowsHide:true})
  this.proc=child;this.port=port
  this.ended=new Promise(ok=>{
    const finished=()=>{if(this.proc===child){this.proc=null;this.port=null}
      try{rmSync(home,{recursive:true,force:true,maxRetries:3})}catch{}ok()}
    child.once('close',finished);child.once('error',()=>{})
  })
  const start=Date.now()
  while(Date.now()-start<60000&&this.proc===child){
   try{if((await models(port)).includes(p.model_name))return p.model_name}catch{}
   await wait(350)
  }
  await this.stop()
  throw Error('独立模型未能启动，请在 Studio 中确认运行配置')
 }
 async stop(){if(this.proc){this.proc.kill();await this.ended}}
}
