import {dirname,join} from 'node:path'
import {createRequire} from 'node:module'
import {spawn} from 'node:child_process'
import {mkdtempSync,readFileSync,writeFileSync,renameSync,rmSync,unlinkSync} from 'node:fs'
import {ensure,hash} from '../workspace.mjs'
import {load,plainFolder,stat,publish,file} from './storage.mjs'
import {packageName} from './imports.mjs'
const require=createRequire(import.meta.url)
const npm=join(dirname(process.execPath),'node_modules','npm')
const cli=join(npm,'bin/npm-cli.js')
const semver=()=>require(join(npm,'node_modules/semver'))
export const accepts=spec=>v=>semver().satisfies(v,spec)
const registry='https://registry.npmjs.org/'
function entries(map={}){
 ensure(map&&typeof map==='object'&&!Array.isArray(map),'无效 npm 清单')
 const list=Object.entries(map)
 for(const [name,spec] of list){
  ensure(packageName(name)&&typeof spec==='string'&&spec.length<=120&&spec.trim()&&semver().validRange(spec),'仅支持标准 npm 版本或版本范围 · '+name)
 }
 return list
}
export function lockCheck(lock){
 ensure([2,3].includes(lock?.lockfileVersion)&&lock.packages?.[''],'需要 npm v2 / v3 锁文件')
 const rows=Object.entries(lock.packages)
 ensure(rows.length<=3500,'锁文件过大')
 for(const [key,item] of rows){
  if(!key)continue
  ensure(key.startsWith('node_modules/')&&key.slice(13).split('/node_modules/').every(packageName)&&!item.link,'不支持本地链接依赖')
  ensure(semver().valid(item.version)&&typeof item.resolved==='string'&&item.resolved.startsWith(registry)&&new URL(item.resolved).origin==='https://registry.npmjs.org'&&/^sha512-[a-zA-Z0-9+/]{86}==$/.test(item.integrity),'锁文件含非公共来源或缺少 SHA-512 · '+key)
 }
}
export function npmPlan(root,pkg){
 const list=[...entries(pkg.dependencies),...entries(pkg.devDependencies),...entries(pkg.optionalDependencies)]
 if(!list.length)return null
 ensure(!pkg.workspaces&&!pkg.overrides&&!pkg.bundleDependencies&&!pkg.bundledDependencies&&!pkg.packageManager?.match(/^(pnpm|yarn|bun)/)&&!['yarn.lock','pnpm-lock.yaml','npm-shrinkwrap.json','bun.lock','bun.lockb'].some(k=>stat(join(root,k))),'其他包管理器、工作区或覆盖规则需单独处理')
 ensure(list.length<=220,'根依赖过多')
 const bytes=load(root,'package-lock.json',12582912)
 const lock=bytes?JSON.parse(bytes):null
 if(lock)lockCheck(lock)
 const present=stat(join(root,'node_modules'))
 const items=list.map(([name,spec])=>{
  const meta=load(root,'node_modules/'+name+'/package.json')
  const version=meta?JSON.parse(meta).version:null
  const pin=lock?.packages['node_modules/'+name]?.version
  return {name,spec,version,ok:!!(version&&accepts(spec)(version)&&(!pin||pin===version)),optional:!!pkg.optionalDependencies?.[name]}
 })
 const manifest={name:packageName(pkg.name)?pkg.name:undefined,version:semver().valid(pkg.version)||undefined,private:true,dependencies:pkg.dependencies,devDependencies:pkg.devDependencies,optionalDependencies:pkg.optionalDependencies}
 return {manifest,items,lock,stamp:hash(load(root,'package.json')),lockStamp:bytes&&hash(bytes),present:!!present}
}
function install(dir,cache,locked,offline,signal){
 const args=[cli,locked?'ci':'install','--ignore-scripts','--no-audit','--no-fund','--no-update-notifier','--no-progress','--fetch-retries=1','--fetch-timeout=22000','--fetch-retry-mintimeout=600','--allow-git=none','--allow-directory=none','--allow-file=none','--allow-remote=none','--registry='+registry,'--cache='+cache,'--userconfig='+join(dir,'empty.ini'),'--globalconfig='+join(dir,'global.ini'),offline?'--offline':'--prefer-offline']
 return new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,args,{cwd:dir,windowsHide:true,stdio:['ignore','pipe','pipe'],signal,timeout:100000,env:{SystemRoot:process.env.SystemRoot,PATH:dirname(process.execPath),TEMP:dir,TMP:dir,HOME:dir,USERPROFILE:dir,APPDATA:dir,LOCALAPPDATA:dir,CI:'true'}})
  let err=''
  child.stdout.resume()
  child.stderr.on('data',b=>err=(err+b).slice(-1600))
  child.once('error',reject)
  child.once('close',code=>resolve({ok:code===0,code:err.match(/error code ([A-Z0-9_]+)/i)?.[1]||'npm '+code}))
 })
}
export async function restoreNpm(project,home,plan,{online,signal}){
 const {manifest,items,lock,stamp,lockStamp,present}=plan
 if(present){
  const missing=items.filter(i=>!i.ok&&!i.optional)
  ensure(!missing.length,'已有 node_modules 与清单不符，保留现场 · '+missing.map(i=>i.name).join(', '))
  return {name:'npm',origin:'项目已有',items,changed:[]}
 }
 ensure(semver().gte(require(join(npm,'package.json')).version,'11.19.0'),'自动安装需要支持来源限制的 npm 11.19 或更新版本')
 const cache=plainFolder(join(home,'Libraries/npm'),true)
 const temp=mkdtempSync(join(home,'Staging/npm-'))
 try{
  writeFileSync(join(temp,'package.json'),JSON.stringify(manifest))
  for(const name of ['empty.ini','global.ini'])writeFileSync(join(temp,name),'')
  if(lock)writeFileSync(join(temp,'package-lock.json'),JSON.stringify(lock))
  let run=await install(temp,cache,!!lock,true,signal),origin='共享缓存'
  signal.throwIfAborted()
  if(!run.ok&&online){
   run=await install(temp,cache,!!lock,false,signal);origin='npm 注册表'
  }
  signal.throwIfAborted()
  ensure(run.ok,'npm '+(online?'安装失败':'离线缓存未命中')+' · '+run.code)
  let bytes=readFileSync(join(temp,'package-lock.json'))
  const checked=JSON.parse(bytes)
  lockCheck(checked)
  if(!lock){
   for(const k of ['name','version'])if(!manifest[k]){delete checked[k];delete checked.packages[''][k]}
   bytes=Buffer.from(JSON.stringify(checked,null,2)+'\n')
  }
  for(const item of items){
   const meta=load(temp,'node_modules/'+item.name+'/package.json')
   if(!meta&&item.optional)continue
   const v=meta&&JSON.parse(meta).version
   ensure(v&&accepts(item.spec)(v)&&checked.packages['node_modules/'+item.name]?.version===v,'包版本未通过验证 · '+item.name)
   item.version=v;item.ok=true
  }
  plainFolder(project)
  const current=load(project,'package-lock.json',12582912)
  ensure(hash(load(project,'package.json'))===stamp&&(current&&hash(current))===lockStamp&&!stat(join(project,'node_modules')),'安装期间清单或依赖目录已变化，未写入')
  if(!lock)publish(project,'package-lock.json',bytes)
  try{renameSync(join(temp,'node_modules'),join(project,'node_modules'))}
  catch(e){if(!lock&&hash(load(project,'package-lock.json',12582912))===hash(bytes))unlinkSync(file(project,'package-lock.json'));throw e}
  return {name:'npm',items,origin,changed:lock?['node_modules']:['node_modules','package-lock.json'],lock:lockStamp||hash(bytes)}
 }finally{rmSync(temp,{force:true,recursive:true,maxRetries:3})}
}
