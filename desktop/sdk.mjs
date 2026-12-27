import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {pathToFileURL} from 'node:url'
import {existsSync} from 'node:fs'
import {cli,root} from './runtime.mjs'
import {configure,execute} from './agent.mjs'
import {save,read,ensure} from './workspace.mjs'

// Each process is short-lived. DSH's durable SDK profile is reused for a
// matching read-only snapshot. Never resume a writer into an older work tree.
export async function viaSDK(options){
 const {dir,model,context,signal,prompt,notify,sessionId,ownerDir=dir}=options
 const home=join(ownerDir,'sdk'),cwd=join(ownerDir,'work')
 const env=configure({...options,profileName:'sdk',home})
 const child=spawn(process.execPath,['--import',pathToFileURL(join(root,'local-only.mjs')).href,join(cli,'lib/bin.js'),'--profile','sdk'],{cwd,env,windowsHide:true,stdio:['pipe','pipe','pipe']})
 let issued=false,seq=0,pending,answer='',reason='',usage,error='',ended=false,timeout=false
 const turns=[],calls=new Map()
 const fail=e=>{ended=true;pending?.reject(e);pending=null}
 const closed=new Promise(resolve=>child.once('close',()=>{fail(Error('DSH SDK 已退出'));resolve()}))
 child.once('error',fail)
 child.stdin.on('error',fail)
 child.stderr.resume()
 const kill=()=>{fail(Error('SDK 已停止'));child.kill()}
 const timer=setTimeout(()=>{timeout=true;kill()},240000)
 signal.addEventListener('abort',kill,{once:true})
 const call=(method,params={})=>new Promise((resolve,reject)=>{
  if(ended)return reject(Error('DSH SDK 已退出'))
  pending={resolve,reject,id:++seq}
  child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:seq,method,params})+'\n')
 })
 const lines=createInterface({input:child.stdout})
 const texts=message=>(message?.content||[]).filter(x=>x.type==='text').map(x=>x.text).join('')
 lines.on('line',line=>{
  try{
   const message=JSON.parse(line)
   if(pending&&message.id===pending.id){
    const p=pending;pending=null
    if(message.error)p.reject(Error(message.error.message))
    else p.resolve(message.result)
    return
   }
   if(message.method!=='session.event'||message.params.sessionId!==sessionId||!issued)return
   const {type,data:d}=message.params.event
   if(type==='assistant/message'){
    answer=d.message.content.some(x=>x.type==='tool-call')?'':texts(d.message).replace(/<think>[\s\S]*?<\/think>/gi,'').trim().slice(0,24000)
    if(d.usage)usage={prompt_tokens:d.usage.inputTokens,completion_tokens:d.usage.outputTokens}
   }else if(type==='tool/call'){
    let a={}
    try{a=JSON.parse(d.arguments)}catch{}
    const name=d.name,file=a.file_path||a.pattern||''
    calls.set(d.callId,{name,file})
    const title=({read:'读取',edit:'编辑',write:'写入',grep:'全文搜索',glob:'查找文件',list_files:'浏览项目',run_tests:'运行项目检查'})[name]||name
    notify('tool',title+' '+String(file).slice(0,130))
   }else if(type==='tool/result'){
    const id=d.message.toolCallId,c=calls.get(id),text=texts(d.message)
    const bad=!!d.message.isError||/^(Error:|Path or tool denied|FAIL)/.test(text)
    turns.push({...c,id,status:bad?'failed':'completed',summary:c?.name==='run_tests'?text.slice(0,800):undefined})
    if(bad||c?.name==='run_tests')notify(bad?'warn':'check',text.split('\n')[0].slice(0,170))
   }else if(type==='turn/end'){
    reason=d.reason.kind
    error=d.reason.error?.message?.slice(0,220)||''
   }
  }catch(e){fail(e)}
 })
 let fallback=false
 try{
  signal.throwIfAborted()
  const init=await call('initialize',{cwd,model,provider:'qset-studio',maxTokens:Math.min(options.options?.maxTokens||3072,Math.floor(context/3))})
  ensure(init.serverInfo.name==='deepseek-harness-sdk-runtime','未知 DSH SDK 服务')
  if(ownerDir!==dir)await call('session/resume',{sessionId})
  notify('stage',ownerDir===dir?'DSH SDK · 新会话':'DSH SDK · 已恢复会话')
  issued=true
  await call('session/prompt',{sessionId,contentBlocks:[{type:'text',text:prompt}]})
  await call('session/wait',{sessionId})
  await call('shutdown').catch(()=>{})
 }catch(e){
  if(signal.aborted||timeout||issued)throw Error(timeout?'开发超过 4 分钟，副本已保留。':e.message)
  fallback=true
 }finally{
  clearTimeout(timer);signal.removeEventListener('abort',kill)
  if(!ended)child.kill()
  await closed
  save(join(dir,'tools.json'),turns)
 }
 if(fallback){
  signal.throwIfAborted()
  notify('warn','SDK 未能建立会话，使用 Headless 执行本轮。')
  return {...await execute(options),engine:'headless'}
 }
 const log=join(dir,'requests.jsonl')
 const count=existsSync(log)?read(log).trim().split('\n').length:0
 let tps,estimated
 if(existsSync(log+'.tps')){
  const last=JSON.parse(read(log+'.tps').trim().split('\n').at(-1))
  if(last.step===count)({tps,estimated}=last)
 }
 if(error)notify('warn',error)
 return {answer,count,tps,estimated,usage,reason:reason||'interrupted',engine:'sdk',sessionId,resumed:ownerDir!==dir}
}
