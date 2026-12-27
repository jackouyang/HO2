import {join,dirname,resolve} from 'node:path'
import {existsSync,readdirSync} from 'node:fs'
import {directory,ensure,hash,scan,within} from '../workspace.mjs'
import {sharedRoot,plainFolder,load,file,transaction,vault,putJSON,stat} from './storage.mjs'
import {browserPlan,materialize,readImports} from './three.mjs'
import {npmPlan,restoreNpm,accepts} from './npm.mjs'
import {detectImports} from './imports.mjs'

const receipt=p=>'Receipts/'+hash(p.toLowerCase())+'.json'
const readJSON=(p,k)=>JSON.parse((load(p,k)?.toString()??'{}').replace(/^\uFEFF/,''))
function curated(project,home){
 const files=readJSON(project,'ho2.resources.json').files??[]
 ensure(Array.isArray(files)&&files.length<=32,'资源清单过大')
 let total=0
 const used=new Set()
 return files.map(({source,target,sha256})=>{
  ensure(/^(Assets|Knowledge|Libraries)\//.test(source)&&!/^Libraries\/npm\//i.test(source)&&/^(assets|docs|vendor)\/.+\.(?:png|webp|jpg|jpeg|woff2?|mp3|ogg|wav|txt|md|json|js|css|glb)$/i.test(target)&&/^[a-f0-9]{64}$/.test(sha256),'请检查共享文件的来源、目标和 SHA-256')
  ensure(!used.has(target.toLowerCase()),'清单目标重复')
  used.add(target.toLowerCase())
  const old=load(project,target),data=load(home,source)
  ensure(data&&hash(data)===sha256,'共享文件缺失或校验失败 · '+source)
  ensure((total+=data.length)<=33554432,'资源清单合计超过 32 MiB')
  ensure(!old||hash(old)===sha256,'已保留不同内容的项目文件 · '+target)
  return {source,key:target,old,data,sha256}
 })
}
function plan(project,home,question){
 const pkg=readJSON(project,'package.json')
 const npm=npmPlan(project,pkg)
 const html=load(project,'index.html')?.toString()||''
 const imports=readImports(html)
 const names=new Set()
 for(const block of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)){
  for(const name of detectImports(block[1]))names.add(name)
 }
 let docs=question,addon=/three\/addons\/utils\/BufferGeometryUtils\.js/.test(html),remaining=1572864,limited=false
 let paths=[]
 try{paths=scan(project,{namesOnly:true}).names}catch{limited=true}
 for(const k of paths){
  if(!/^(?:[^/]+\.md|.+\.[cm]?[jt]sx?)$/i.test(k)||/three\.module|\.min\.js/.test(k))continue
  const text=load(project,k,262144)?.toString()||''
  if((remaining-=text.length)<0){limited=true;break}
  if(/\.md$/i.test(k)){
   if(!question||/\.md|文档|项目说明|markdown|brief/i.test(question))docs+='\n'+text
   continue
  }
  for(const n of detectImports(text))names.add(n)
  if(/three\/addons\/utils\/BufferGeometryUtils\.js/.test(text))addon=true
 }
 const spec=npm?.items.find(x=>x.name==='three')?.spec
 const versionsWanted=spec?[accepts(spec)]:[]
 for(const m of docs.matchAll(/\bthree(?:\.js)?\s*(?:@\s*(0\.\d+\.\d+)|r(\d{3})\b)/ig))versionsWanted.push(v=>v===(m[1]||'0.'+m[2]+'.0'))
 const brief=!html&&!npm&&/\bthree\.js\b/i.test(docs)&&!/(?:不用|禁止|不使用|不要|without|avoid)\s*three\.js/i.test(docs)
 const three=browserPlan(project,{imports,versionsWanted,needs:brief||(!npm&&names.has('three')),addon})
 const files=curated(project,home)
 ensure(!three||!files.some(f=>three.dest.some(k=>k.toLowerCase()===f.key.toLowerCase())),'资源与自动库目标重复')
 const unknown=[...names].filter(n=>!(three&&n==='three')&&!Object.hasOwn(imports,n)&&!npm?.items.some(x=>x.name===n)).slice(0,40)
 return {npm,three,files,unknown,limited}
}
export function describe(result){
 return [...result.items.map(i=>i.name+(i.version?'@'+i.version:'')+' · '+i.origin+(i.entry?' · '+i.entry:'')+(i.changed.length?' · 已写入 '+i.changed.length+' 项':'')),...result.warnings].join('；')
}
export class ResourceManager{
 constructor({home=sharedRoot,roots=[],download}={}){
  this.home=resolve(home);this.roots=roots;this.download=download
 }
 check(path){
  const project=directory(plainFolder(resolve(path)))
  ensure(!within(this.home,project)&&!within(project,this.home),'项目与资源库不能互相包含')
  if(stat(this.home))plainFolder(this.home)
  return project
 }
 status(path){
  const project=this.check(path),home=this.home
  const result={home,rows:[],warnings:[],node:process.version,npm:existsSync(join(dirname(process.execPath),'node_modules/npm/bin/npm-cli.js')),versions:[]}
  try{
   const {npm,three,files,unknown,limited}=plan(project,home,'')
   if(three)result.rows.push(['Three.js · '+three.version,three.dest.join(' · '),three.stub?'替换占位文件':three.dest.every(k=>load(project,k))?'已检测':'待补齐'])
   for(const x of npm?.items||[])result.rows.push([x.name,x.spec,x.ok?x.version:'待核对'])
   for(const f of files)result.rows.push([f.key,f.source,f.old?'已校验':'待复用'])
   if(unknown.length)result.warnings.push('仅发现导入，未声明版本 · '+unknown.join('、'))
   if(limited)result.warnings.push('源码扫描范围有限，优先依据清单')
  }catch(e){result.warnings.push(e.message)}
  if(stat(home)){
   result.last=readJSON(home,receipt(project))
   const recipes=join(home,'Receipts')
   const packages=new Set()
   if(stat(recipes)){
    for(const k of readdirSync(plainFolder(recipes)).filter(k=>/^[0-9a-f]{64}\.json$/.test(k)).slice(0,150)){
     try{
      const items=readJSON(home,'Receipts/'+k).items
      const npm=items.find(item=>item.name==='npm'&&item.lock)
      for(const dep of npm?.items||[])if(dep.ok)packages.add(dep.name+'@'+dep.version)
     }catch{}
    }
   }
   result.packages=[...packages].sort().slice(0,60)
   const dir=join(home,'Libraries/three')
   if(stat(dir))result.versions=readdirSync(plainFolder(dir),{withFileTypes:true}).filter(x=>x.isDirectory()&&/^0\.\d+\.\d+$/.test(x.name)).map(x=>x.name)
  }
  return result
 }
 async sync(path,{question='',online=false,signal=new AbortController().signal}={}){
  signal.throwIfAborted()
  const project=this.check(path),home=this.home
  const {npm,three,files,unknown,limited}=plan(project,home,question)
  const result={date:new Date().toISOString(),items:[],warnings:[],unknown,limited}
  if(unknown.length)result.warnings.push('未声明版本，仅提示 · '+unknown.join('、'))
  if(!three&&!npm&&!files.length)return result
  vault(home)
  const key=receipt(project),prior=readJSON(home,key)
  result.backup=prior.backup
  const run=async fn=>{
   try{
    const item=await fn()
    result.items.push(item)
    if(item.backup)result.backup=item.backup
   }catch(e){signal.throwIfAborted();result.warnings.push(e.message)}
   putJSON(home,key,result)
  }
  const opts={online,signal,roots:this.roots,download:this.download}
  if(three)await run(()=>materialize(project,home,three,opts))
  if(npm)await run(()=>restoreNpm(project,home,npm,opts))
  if(files.length)await run(()=>{
   const changes=files.filter(f=>!f.old)
   transaction(project,home,changes,signal)
   return {name:'共享文件',origin:'资源清单',changed:changes.map(f=>f.key),artifacts:files.map(({key,source,sha256})=>({key,source,sha256}))}
  })
  return result
 }
}
