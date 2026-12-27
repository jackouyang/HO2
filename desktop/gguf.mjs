import {join,basename} from 'node:path'
import {execFile,spawn} from 'node:child_process'
import {promisify} from 'node:util'
import {availableParallelism,freemem,totalmem,cpus} from 'node:os'
import {createServer} from 'node:net'
import {createHash,randomUUID} from 'node:crypto'
import {Transform} from 'node:stream'
import {pipeline} from 'node:stream/promises'
import {createWriteStream,existsSync,mkdirSync,readdirSync,statSync,statfsSync,unlinkSync,renameSync,lstatSync,openSync,readSync,closeSync} from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'
import {ensure,save,json,directory,hash} from './workspace.mjs'
import {isolated,models} from './runtime.mjs'
import {fit} from './fit.mjs'
import {consumer} from './consumer.mjs'

const runtime=join(process.env.LOCALAPPDATA||'','com.stratastudio.desktop/qwen36/runtimes/b12988-cuda12.4/llama-server.exe')
const MiB=1024**2
export async function hardware(){
 let gpu='',gpuFree=0,gpuTotal=0
 try{
  const {stdout}=await promisify(execFile)(join(process.env.SystemRoot,'System32/nvidia-smi.exe'),['--query-gpu=name,memory.total,memory.free','--format=csv,noheader,nounits'],{windowsHide:true,timeout:3000})
  const [name,total,free]=stdout.trim().split(/\r?\n/)[0].split(/,\s*/)
  if(Number.isInteger(+free)&&Number.isInteger(+total)){gpu=name;gpuFree=+free*MiB;gpuTotal=+total*MiB}
 }catch{}
 return {gpu,gpuFree,gpuTotal,ramTotal:totalmem(),ramFree:freemem(),cpu:cpus()[0]?.model,threads:availableParallelism(),runtime:existsSync(runtime)}
}
const repoPattern=/^[\w][\w.-]{0,94}\/[\w][\w.-]{0,94}$/
const digest=/^[a-f0-9]{64}$/
function acceptable(file){
 return typeof file==='string'&&/^(?:[\w.-]+\/)*[\w.-]+\.gguf$/i.test(file)&&!file.split('/').some(s=>s==='.'||s==='..')&&!/mmproj|-\d{5}-of-\d{5}\.gguf$/i.test(file)
}
export function candidates(data,hw){
 ensure(/^[a-f0-9]{40}$/.test(data.sha)&&Array.isArray(data.siblings),'仓库元数据不完整')
 return data.siblings.filter(f=>acceptable(f.rfilename)&&digest.test(f.lfs?.sha256)&&Number.isSafeInteger(f.size)&&f.size>0)
 .map(f=>({file:f.rfilename,bytes:f.size,sha:f.lfs.sha256,revision:data.sha,...fit(f.size,hw)}))
 .sort((a,b)=>['gpu','hybrid','cpu','insufficient'].indexOf(a.mode)-['gpu','hybrid','cpu','insufficient'].indexOf(b.mode)||b.bytes-a.bytes)
}
async function publicFetch(url,signal){
 for(let i=0;i<6;i++){
  const u=new URL(url)
  ensure(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&/^(?:(?:[\w-]+\.)*huggingface\.co|(?:[\w-]+\.)+hf\.co)$/.test(u.hostname),'已阻止未知下载站点')
  const r=await fetch(u,{signal,redirect:'manual'})
  if(r.status===200)return r
  await r.body?.cancel()
  ensure(r.status>=300&&r.status<400&&r.headers.has('location'),'无法读取公开模型 · HTTP '+r.status)
  url=new URL(r.headers.get('location'),u)
 }
 throw Error('重定向过多')
}
function magic(file){
 const fd=openSync(file,'r'),b=Buffer.alloc(8)
 try{readSync(fd,b,0,b.length,0)}finally{closeSync(fd)}
 ensure(b.toString('ascii',0,4)==='GGUF'&&[2,3].includes(b.readUInt32LE(4)),'不是受支持的 GGUF v2/v3 文件')
}
export async function receive(body,part,item,progress,signal){
 const h=createHash('sha256')
 let size=0,last=0
 const count=new Transform({transform(b,_,cb){
  size+=b.length
  if(size>item.bytes)return cb(Error('下载超出预期长度'))
  h.update(b)
  if(Date.now()-last>300){last=Date.now();progress(size)}
  cb(null,b)
 }})
 await pipeline(body,count,createWriteStream(part,{flags:'wx'}),{signal})
 ensure(size===item.bytes&&h.digest('hex')===item.sha,'文件长度或 SHA-256 校验失败')
 magic(part)
}
export class ModelStore{
 constructor(data,send=()=>{}){
  this.home=join(data,'gguf');this.send=send;this.tickets=new Map()
 }
 catalog(){
  if(!existsSync(this.home))return []
  const list=[]
  for(const entry of readdirSync(directory(this.home))){
   if(!/^[a-f0-9]{64}\.json$/.test(entry))continue
   try{
    const m=json(join(this.home,entry))
    ensure(entry===m.sha+'.json'&&repoPattern.test(m.repo)&&acceptable(m.file),'无效模型记录')
    const modelPath=join(this.home,m.sha+'.gguf'),st=lstatSync(modelPath)
    ensure(st.isFile()&&!st.isSymbolicLink()&&st.size===m.bytes&&st.mtimeMs===m.modified,'模型已变更')
    const model=basename(m.file,'.gguf').slice(0,115)+'-'+m.sha.slice(0,8)
    list.push({name:'gguf:'+m.sha,file:m.file,modelPath,model,label:m.repo+' · '+m.file,reason:existsSync(runtime)?'':'未安装 llama.cpp 运行时',stamp:hash(JSON.stringify(m)),bytes:m.bytes})
   }catch{}
  }
  return list
 }
 async search(name){
  const repo=String(name).trim().replace(/^https:\/\/huggingface\.co\//,'').replace(/\/$/,'')
  ensure(repoPattern.test(repo),'请输入 Hugging Face 的作者名/仓库名')
  const r=await publicFetch('https://huggingface.co/api/models/'+repo+'?blobs=true',AbortSignal.timeout(16000))
  const hw=await hardware(),options=candidates(await r.json(),hw)
  this.tickets.clear()
  const items=options.slice(0,300).map(m=>{
   const token=randomUUID()
   this.tickets.set(token,{...m,repo})
   return {...m,token}
  })
  return {repo,hw,items}
 }
 async download(token){
  const m=this.tickets.get(token)
  ensure(m&&!this.ctrl,'请先重新查询模型，或等待当前下载完成')
  this.tickets.delete(token)
  mkdirSync(this.home,{recursive:true})
  directory(this.home)
  const file=join(this.home,m.sha+'.gguf'),part=join(this.home,randomUUID()+'.part')
  ensure(!existsSync(file),'模型已经在本地库中')
  const fs=statfsSync(this.home)
  ensure(fs.bavail*fs.bsize>m.bytes+512*MiB,'F 盘空间不足')
  const ctrl=this.ctrl=new AbortController()
  try{
   const r=await publicFetch('https://huggingface.co/'+m.repo+'/resolve/'+m.revision+'/'+m.file,ctrl.signal)
   await receive(r.body,part,m,size=>this.send({event:'model-progress',size,total:m.bytes}),ctrl.signal)
   ctrl.signal.throwIfAborted()
   ensure(!existsSync(file),'模型已经存在')
   renameSync(part,file)
   try{save(join(this.home,m.sha+'.json'),{...m,modified:statSync(file).mtimeMs})}
   catch(e){unlinkSync(file);throw e}
   return 'gguf:'+m.sha
  }finally{
   this.ctrl=null
   if(existsSync(part))unlinkSync(part)
  }
 }
 cancel(){this.ctrl?.abort()}
}
async function freePort(){
 const server=createServer()
 await new Promise((ok,no)=>server.on('error',no).listen(0,'127.0.0.1',ok))
 const port=server.address().port
 await new Promise(ok=>server.close(ok))
 return port
}
export class LlamaCore{
 constructor(data,onExit){this.data=data;this.onExit=onExit}
 async start(item,progress,signal){
  const hw=await hardware(),plan=fit(item.bytes,hw)
  ensure(hw.runtime&&plan.mode!=='insufficient','当前资源不足或缺少 llama.cpp')
  magic(item.modelPath)
  const port=await freePort(),home=join(this.data,'gguf','server')
  mkdirSync(home,{recursive:true});directory(home)
  signal.throwIfAborted()
  progress('本机 GGUF · '+plan.mode+' · '+plan.context/1024+'K')
  const args=['--model',item.modelPath,'--host','127.0.0.1','--port',String(port),'--alias',item.model,'--no-webui','--no-mmproj','--parallel','1','--threads',String(plan.threads),'--ctx-size',String(plan.context),'--gpu-layers',plan.mode==='cpu'?'0':'auto','--fit','on','--fit-target','2048']
  const limits=consumer(hw)
  if(limits.id!=='balanced')args.push('--batch-size',String(limits.promptBatch),'--ubatch-size',String(limits.microBatch))
  const child=this.bridge=spawn(runtime,args,{windowsHide:true,env:isolated(home),cwd:home,stdio:['ignore','ignore','pipe']})
  let detail=''
  child.stderr.on('data',b=>detail=(detail+b.toString()).slice(-300))
  child.on('error',e=>detail=e.message)
  this.closed=new Promise(ok=>child.once('close',()=>{
   if(this.bridge===child){this.bridge=null;this.item=null;this.port=null;this.onExit('GGUF 服务已退出')}
   ok()
  }))
  try{
   const due=Date.now()+150000
   while(this.bridge===child&&Date.now()<due){
    signal.throwIfAborted()
    try{
     const ids=await models(port)
     const r=await fetch('http://127.0.0.1:'+port+'/health',{redirect:'error',signal:AbortSignal.timeout(1500)})
     if(ids.includes(item.model)&&r.ok&&this.bridge===child){
      signal.throwIfAborted()
      this.item=item;this.port=port
      this.info={capacity:plan.context,backend:'llama.cpp'}
      return {ids,port,item,info:this.info}
     }
    }catch{}
    await wait(350,undefined,{signal})
   }
   throw Error('GGUF 加载失败，当前运行时可能不支持此架构。'+detail.slice(-150))
  }catch(e){await this.stop();throw e}
 }
 async stop(){
  const child=this.bridge
  this.bridge=null;this.item=null;this.port=null
  if(child){child.kill();await this.closed}
 }
}
