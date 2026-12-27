import {spawn} from 'node:child_process'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {mkdirSync,readdirSync,existsSync} from 'node:fs'
import {createInterface} from 'node:readline'
import {cli,isolated,root,models} from './runtime.mjs'
import {safe,textFile,directory,ensure,json,save} from './workspace.mjs'
import {executable,verificationKey,verifyGrant} from './project-check.mjs'
import {inspectStack} from './stack.mjs'

export function discover(path){
 const names=readdirSync(directory(path),{withFileTypes:true}).filter(f=>f.isFile()).map(f=>f.name)
 let pkg=''
 try{pkg=textFile(safe(path,'package.json'))}catch{}
 const data=inspectStack(names,pkg)
 if(names.some(n=>/(?:^test|[.](test|spec))\.[cm]?js$/i.test(n))&&!data.checks.includes('npm test'))data.checks.unshift('node --test')
 if(names.includes('test.ps1')){data.stacks.push('PowerShell');data.checks.push('pwsh -NoProfile -NonInteractive -File test.ps1')}
 const key=data.checks.length?verificationKey(path):null
 return {...data,key,available:key?data.checks.filter(label=>executable(label)):[]}
}
export function studioPatch({port,model,context,maxTokens,path,home,approved=[],key}){
 return [
  ...['headless-startup','headless-runner','tool-plugin-manager','llm-deepseek','llm-deepseek-account','session-title-llm','web-fetch-http','tool-web','web-search-deepseek','web-deepseek-api','plugin-manager'].map(id=>({id,disabled:true})),
  {id:'agent-default-model',config:{provider:'qset-studio',model}},
  {id:'llm-pi-ai',config:{providers:{'qset-studio':{api:'openai-completions',baseURL:'http://127.0.0.1:'+port+'/v1',apiKeyEnv:'QSET_LOCAL_KEY',models:[{id:model,contextWindow:context,reasoningEfforts:false}],retryPolicy:{mode:'normal',maxRetries:0},defaultMaxTokens:Math.min(maxTokens,Math.floor(context/3))}}}},
  {id:'session-query-sqlite',config:{path:':memory:',openAt:'first-search'}},
  {insert:[{id:'tool-ask-user',name:'@deepseek-ai/dsh-tool-ask-user'},...(approved.length?[{id:'qset-mcp',name:'@deepseek-ai/dsh-mcp-client',config:{serverName:'qset',transport:'stdio',command:process.execPath,args:[join(root,'check-mcp.mjs')],cwd:path,toolCallTimeoutMs:380000,env:{QSET_PROJECT:path,QSET_GRANT:key,QSET_CHECKS:JSON.stringify(approved),TEMP:home,TMP:home,HOME:home,USERPROFILE:home,NPM_CONFIG_CACHE:join(home,'npm'),PYTHONDONTWRITEBYTECODE:'1'}}}]:[]),{id:'qset-project-channel',name:pathToFileURL(join(root,'engineering-plugin.mjs')).href}]}]
}
export class Engineering{
 constructor(onEvent=()=>{}){this.onEvent=onEvent;this.waiting=new Map();this.seq=0}
 async start(opts){
  const {home,path,model,port,thinking}=opts
  ensure(cli&&json(join(cli,'package.json')).version==='0.2.1-rc.2','完整工程需要本机 DSH 0.2.1-rc.2')
  ensure(!this.child,'已有工程进程')
  ensure(directory(path)===path,'工程位置已变化')
  ensure((await models(port)).includes(model),'Studio 模型尚未就绪，请刷新')
  mkdirSync(home,{recursive:true})
  directory(home)
  const patch=join(home,'qset.patch.yml')
  ensure((opts.approved||[]).every(x=>discover(path).available.includes(x)),'工程检查已变化')
  if(opts.approved?.length){
   opts.key??=verificationKey(path)
   verifyGrant(path,opts.key)
  }
  save(patch,studioPatch(opts))
  const env={...isolated(home),DSH_HOME:home,DSH_AGENTS_HOME:join(path,'.agents'),DSH_TELEMETRY_DISABLED:'1',DSH_PERMISSION_MODE:'workspace-write',QSET_LOCAL_KEY:'local-only',QSET_MODEL:model,QSET_THINKING:thinking,QSET_ENDPOINT:'http://127.0.0.1:'+port+'/v1',PYTHONDONTWRITEBYTECODE:'1',PYTHONUTF8:'1',NPM_CONFIG_CACHE:join(home,'npm'),DOTNET_CLI_HOME:home,CARGO_HOME:join(home,'cargo'),GOPATH:join(home,'go'),GOCACHE:join(home,'go-build'),GRADLE_USER_HOME:join(home,'gradle'),COMSPEC:process.env.COMSPEC,PATHEXT:process.env.PATHEXT,WINDIR:process.env.WINDIR}
  const args=['--import',pathToFileURL(join(root,'engineering-local.mjs')).href,join(cli,'lib/bin.js'),'--profile','headless','--patch',patch]
  const child=this.child=spawn(process.execPath,args,{cwd:path,env,windowsHide:true,stdio:['ignore','pipe','pipe','ipc']})
  this.opts=opts;this.env=env
  this.ready=false;this.detail='';this.closing=false
  const ready=new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>fail(Error('DSH 工程启动超时 '+this.detail)),60000)
   const fail=e=>{clearTimeout(timer);reject(e)}
   child.once('error',fail)
   child.once('close',()=>{
    if(this.child!==child)return
    this.child=null;this.ready=false
    const error=Error('工程服务已退出 '+this.detail)
    fail(error)
    for(const cb of this.waiting.values())cb({error:error.message})
    this.waiting.clear()
    this.onEvent({event:'closed',requested:this.closing})
   })
   for(const stream of [child.stdout,child.stderr])createInterface({input:stream}).on('line',line=>{
    if(!this.ready&&!/https?:\/\/|token|apiKey/i.test(line))this.detail=(this.detail+' '+line).slice(-1250)
   })
   child.on('message',m=>{
    if(m.event==='online'){this.ready=true;clearTimeout(timer);resolve();return}
    if(m.event)this.onEvent(m)
    else this.waiting.get(m.id)?.(m)
   })
  })
  try{await ready}
  catch(e){await this.stop();throw e}
 }
 call(op,args={}){
  return new Promise((resolve,reject)=>{
   const child=this.child
   if(!child?.connected)return reject(Error('工程尚未连接'))
   const id=++this.seq
   const timeout=setTimeout(()=>done({error:'DSH 工程操作超时，未自动重发'}),25000)
   const done=({out,error})=>{clearTimeout(timeout);this.waiting.delete(id);if(error)reject(Error(error));else resolve(out)}
   this.waiting.set(id,done)
   child.send({id,op,args},e=>{if(e)done({error:e.message})})
  })
 }
 async stop(){
  const child=this.child
  if(!child)return
  this.closing=true
  await new Promise(ok=>{
   const timer=setTimeout(()=>child.kill(),5000)
   child.once('close',()=>{clearTimeout(timer);ok()})
   if(child.connected)child.send({op:'end'},()=>{})
   else child.kill()
  })
 }
}
