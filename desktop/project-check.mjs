import {spawn} from 'node:child_process'
import {join,dirname,isAbsolute,delimiter} from 'node:path'
import {existsSync,statSync,realpathSync,readdirSync,readFileSync,lstatSync} from 'node:fs'
import {directory,ensure,hash} from './workspace.mjs'

// Pin common root-level test entry points while a verification grant is live.
// This does not isolate arbitrary code loaded by the tests.
export function verificationKey(path){
 const pattern=/^(?:package\.json|\.npmrc|test\.ps1|pyproject\.toml|pytest\.ini|conftest\.py|Cargo\.toml|go\.mod|pom\.xml|.*\.(?:csproj|fsproj)|test.*\.py|.*_test\.(?:go|py)|(?:test.*|.*\.(?:spec|test))\.[cm]?[jt]sx?)$/i
 const entries=[]
 let bytes=0
 for(const name of readdirSync(directory(path)).filter(n=>pattern.test(n)).sort()){
  const file=join(path,name),st=lstatSync(file)
  if(!st.isFile()||st.nlink!==1||(bytes+=st.size)>16777216)return null
  entries.push([name,hash(readFileSync(file))])
 }
 return hash(JSON.stringify(entries))
}
export function verifyGrant(path,key){
 ensure(key&&key===verificationKey(path),'项目根目录的测试或配置已变化，请结束工程，核对后重新授权')
}
// Named, opt-in project checks. Only fixed argv arrays cross this boundary.
// Project scripts themselves are trusted code, including npm pre/post hooks.
export function executable(label){
 const node=process.execPath
 if(label==='node --test')return [node,'--permission','--allow-fs-read=.', '--test','--test-isolation=none']
 const [cmd,...args]=label.split(' ')
 if(/^npm (test|run (build|lint))$/.test(label)){
  const entry=join(dirname(node),'node_modules','npm','bin','npm-cli.js')
  if(existsSync(entry))return [node,entry,...args]
 }
 if(!/^(?:pwsh -NoProfile -NonInteractive -File test\.ps1|python -m (?:unittest discover|pytest)|cargo test|dotnet test|go test \.\/\.\.\.|mvn test|(?:bun|pnpm|yarn) run (?:test|lint|build))$/.test(label))return
 for(const dir of process.env.PATH.split(delimiter)){
  if(!isAbsolute(dir))continue
  const candidate=join(dir,cmd+'.exe')
  if(existsSync(candidate)&&statSync(candidate).isFile())return [realpathSync(candidate),...args]
 }
}
export async function runCheck(path,label,env,signal,timeoutMs=120000){
 ensure(directory(path)===path,'工程路径发生变化')
 const spec=executable(label)
 ensure(spec,'未找到受支持的工程运行时')
 signal?.throwIfAborted()
 return new Promise(resolve=>{
  const start=Date.now()
  const p=spawn(spec[0],spec.slice(1),{cwd:path,windowsHide:true,stdio:['ignore','pipe','pipe'],shell:false,env})
  let output='',timeout=false,aborted=false
  const append=s=>output=(output+s).slice(-8192)
  for(const stream of [p.stdout,p.stderr])stream.setEncoding('utf8').on('data',append)
  const end=()=>{
   if(!p.pid||p.exitCode!==null||p.signalCode)return
   const killer=spawn(join(process.env.SystemRoot,'System32','taskkill.exe'),['/PID',String(p.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'})
   killer.on('error',()=>p.kill())
  }
  const abort=()=>{aborted=true;end()}
  const timer=setTimeout(()=>{timeout=true;end()},timeoutMs)
  signal?.addEventListener('abort',abort,{once:true})
  p.on('error',e=>append(e.message))
  p.on('close',exit=>{
   clearTimeout(timer);signal?.removeEventListener('abort',abort)
   resolve({label,exit,output,ms:Date.now()-start,timeout,aborted})
  })
 })
}
