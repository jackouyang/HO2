import {existsSync,mkdirSync} from 'node:fs'
import {join,isAbsolute} from 'node:path'
import {spawn} from 'node:child_process'
import {ensure} from './workspace.mjs'
const labels={codex:'Codex / ChatGPT',claude:'Claude Code'}
function executable(kind){
 ensure(Object.hasOwn(labels,kind),'未知顾问')
 const paths=kind==='codex'?[join(process.env.LOCALAPPDATA||'','Programs/OpenAI/Codex/bin')]:[join(process.env.USERPROFILE||'','.local/bin')]
 for(const dir of paths.concat((process.env.PATH||'').split(';'))){
  if(!isAbsolute(dir))continue
  const path=join(dir,kind+'.exe')
  if(existsSync(path))return path
 }
}
export function invocation(kind){
 if(kind==='claude')return ['-p','--output-format','json','--tools','','--setting-sources','','--strict-mcp-config','--no-session-persistence','--permission-mode','dontAsk','--disable-slash-commands']
 ensure(kind==='codex','未知顾问')
 return ['exec','--ignore-user-config','--ignore-rules','--ephemeral','--skip-git-repo-check','--sandbox','read-only','--json',
  ...['shell_tool','unified_exec','apps','plugins','hooks','multi_agent'].flatMap(k=>['-c','features.'+k+'=false']),
  '-c','web_search="disabled"','-c','project_doc_max_bytes=0','-']
}
export function parseAnswer(kind,stdout){
 if(kind==='claude'){
  const o=JSON.parse(stdout)
  ensure(!o.is_error&&typeof o.result==='string'&&o.result.trim(),'Claude 未返回回答')
  return {answer:o.result,usage:o.usage}
 }
 const rows=stdout.trim().split(/\r?\n/).map(s=>JSON.parse(s))
 const answer=rows.filter(e=>e.type==='item.completed'&&e.item?.type==='agent_message').map(e=>e.item.text).join('\n')
 ensure(answer.trim()&&rows.some(e=>e.type==='turn.completed'),'Codex 未完成复核')
 return {answer,usage:rows.findLast(e=>e.type==='turn.completed')?.usage}
}
function execute(path,args,dir,signal,text=''){
 const env={...process.env,TEMP:dir,TMP:dir,NO_COLOR:'1',DISABLE_AUTOUPDATER:'1'}
 for(const key of Object.keys(env))if(/^(OPENAI_|ANTHROPIC_|CODEX_API_|CLAUDE_CODE_|QSET_|AZURE_OPENAI_)/i.test(key))delete env[key]
 return new Promise((resolve,reject)=>{
  const child=spawn(path,args,{cwd:dir,env,windowsHide:true,signal,timeout:text?180000:10000,stdio:['pipe','pipe','pipe']})
  let out='',err=''
  child.on('error',reject)
  child.stdin.on('error',()=>{})
  child.stdout.setEncoding('utf8').on('data',d=>{out+=d;if(out.length>1500000)child.kill()})
  child.stderr.setEncoding('utf8').on('data',d=>{err=(err+d).slice(-1500)})
  child.once('close',code=>resolve({code,out,err}))
  child.stdin.end(text)
 })
}
export class Advisors{
 constructor(data){this.dir=join(data,'advisor-empty')}
 async status(kind){
  const path=executable(kind)
  if(!path)return {ready:false,reason:'未找到官方 CLI'}
  mkdirSync(this.dir,{recursive:true})
  try{
   const r=await execute(path,kind==='codex'?['login','status']:['auth','status','--json'],this.dir)
   const ready=r.code===0&&(kind==='codex'?/logged in using chatgpt/i.test(r.out+r.err):this.claudeLogin(JSON.parse(r.out)))
   return {ready,path,reason:ready?'已识别订阅账号登录方式':'请先在官方 CLI 使用订阅账号登录'}
  }catch{return {ready:false,path,reason:'无法确认登录方式'}}
 }
 claudeLogin(o){return o.loggedIn===true&&o.authMethod==='claude.ai'&&o.apiProvider==='firstParty'}
 async ask({kind,text,approved,signal}){
  ensure(approved===true&&typeof text==='string'&&text.trim()&&text.length<=18000,'须确认发送 1–18,000 字的顾问问题')
  ensure(!this.ctrl,'已有顾问正在回答')
  const ctrl=this.ctrl=new AbortController()
  try{
   const status=await this.status(kind)
   ensure(status.ready,status.reason)
   const abort=signal?AbortSignal.any([ctrl.signal,signal]):ctrl.signal
   abort.throwIfAborted()
   const r=await execute(status.path,invocation(kind),this.dir,abort,text)
   ensure(r.code===0,'官方客户端未能完成请求，请检查版本、登录和额度。没有自动重试。')
   return parseAnswer(kind,r.out)
  }finally{this.ctrl=null}
 }
 cancel(){this.ctrl?.abort()}
}
