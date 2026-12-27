import {join,dirname} from 'node:path'
import {readdirSync} from 'node:fs'
import {ensure,hash} from '../workspace.mjs'
import {load,file,stat,plainFolder,publish,transaction} from './storage.mjs'

const versions={
 '0.170.0':['08fd7545d13d2c7fb65ab691530a802dafefd638596501854f267d0fb13c39e7','4c40a1ef62450b857c3b2aaf294936304cd552d965fbcd9d32d4c5bcf4ba4454','c25b7930e570e9ec56173cd3b866ec8d2e10016630db3937efb439daf1cedbf6'],
 '0.160.0':['3e690ac7d180b0aadf0891bea39eec643e29e2d3e75c99b18689518665f69ba6','852e0e8699169bf9f6fdc6bda3e682d078dcbc738b5d33e74df594721bff271d','9be041e96308775d00e2695cc607645b9a9b64fd7c0e759dd8f7c00a8d92becb']
}
// Only pinned third-party code is admitted outside the normal source snapshot.
const paths=['three.module.js','three.module.min.js','BufferGeometryUtils.js','addons/utils/BufferGeometryUtils.js']
export function browserKeys(){
 return ['lib','vendor'].flatMap(dir=>paths.map(name=>dir+'/'+name))
}
export function verifiedBrowserFile(project,key){
 if(!browserKeys().includes(key))return null
 const buf=load(project,key,1200000)
 if(buf&&Object.values(versions).some(row=>row[key.endsWith('Utils.js')?2:0]===hash(buf)))return buf
 return null
}
const names=['three.module.min.js','LICENSE','BufferGeometryUtils.js']
const remote=['build/three.module.min.js','LICENSE','examples/jsm/utils/BufferGeometryUtils.js']
export function readImports(html){
 const block=html.match(/<script\b[^>]*\btype\s*=\s*["']importmap["'][^>]*>([\s\S]*?)<\/script\s*>/i)
 if(!block)return {}
 const imports=JSON.parse(block[1]).imports||{}
 ensure(typeof imports==='object','无效 importmap')
 return imports
}
const pathOf=s=>s.replace(/^\.\//,'')
export function browserPlan(project,{imports,needs,versionsWanted=[],addon=false}){
 if(!needs&&!imports.three)return null
 const key=pathOf(imports.three||'./vendor/three.module.min.js')
 ensure(/^(?:vendor|lib)\/three\.module(?:\.min)?\.js$/i.test(key),'Three.js 已指定其他来源，保留原配置')
 const existing=load(project,key)
 const exact=Object.keys(versions).find(v=>existing&&hash(existing)===versions[v][0])
 const emptyStub=existing?.toString().replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|console\.warn\(['"][^\n]*?['"]\);?|export\s+const\s+\w+\s*=\s*(?:class\s*)?\{\s*\}\s*;?|export\s+const\s+REVISION\s*=\s*['"]\d+-stub['"]\s*;?/g,'').trim()===''
 const stub=emptyStub&&!!existing&&existing.length<=8192&&/Three\.js[^\n]*stub/i.test(existing.toString())&&/REVISION\s*=\s*['"]\d+-stub['"]/.test(existing.toString())&&/export\s+const\s+WebGLRenderer\s*=\s*class\s*\{\s*\}/.test(existing.toString())
 ensure(!existing||stub||exact,'现有 Three.js 未知或有本地改动，保留原文件')
 const choices=Object.keys(versions).filter(v=>versionsWanted.every(test=>test(v)))
 ensure(choices.length&&(!exact||choices.includes(exact)),'Three.js 版本冲突，未改动项目')
 const version=exact||choices[0]
 const dest=[key,dirname(key)+'/THREE-LICENSE.txt']
 if(addon){
  const extra=pathOf(imports['three/addons/utils/BufferGeometryUtils.js']||(imports['three/addons/']||'./vendor/addons/')+'utils/BufferGeometryUtils.js')
  ensure(/^(vendor|lib)\/(?:addons\/utils\/)?BufferGeometryUtils\.js$/.test(extra),'请检查 Three.js 扩展映射')
  dest.push(extra)
 }
 return {version,dest,stub,stamp:existing?hash(existing):null}
}
function* candidates(roots,project){
 let visited=0
 function* walk(p,depth){
  if(++visited>400||p.toLowerCase()===project.toLowerCase())return
  try{
   plainFolder(p)
   for(const name of ['vendor','lib']){
    const folder=join(p,name)
    if(stat(folder)?.isDirectory()&&!stat(folder).isSymbolicLink())yield folder
   }
   if(depth>0)for(const e of readdirSync(p,{withFileTypes:true})){
    if(visited>400)return
    if(e.isDirectory()&&!e.isSymbolicLink()&&!/^(?:\.|node_modules$|runs$|tmp$|build$|dist$|evidence$|vendor$|lib$)/i.test(e.name))yield* walk(join(p,e.name),depth-1)
   }
  }catch{}
 }
 for(const r of roots)yield* walk(r,2)
}
async function fetchPinned(url,signal){
 const r=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(18000)]),redirect:'error',credentials:'omit'})
 ensure(r.ok,'公共库下载失败 HTTP '+r.status)
 let size=0;const parts=[]
 for await(const b of r.body){size+=b.length;ensure(size<=1200000,'公共库大小异常');parts.push(b)}
 return Buffer.concat(parts)
}
export async function materialize(project,home,plan,{roots,online,signal,download=fetchPinned}){
 const {version,dest,stamp,stub}=plan
 const files=[],sources=new Set(),pins=versions[version],artifacts=[]
 const local=load(project,dest[0])
 ensure((local?hash(local):null)===stamp,'依赖在准备期间已经变化')
 for(const [i,key] of dest.entries()){
  signal.throwIfAborted()
  const old=load(project,key)
  const cacheKey='Libraries/three/'+version+'/'+names[i]
  const cached=load(home,cacheKey)
  const valid=b=>b&&hash(b)===pins[i]
  const need=!valid(old)
  ensure(!old||!need||i===0&&stub,'不会覆盖未知文件 · '+key)
  let bytes=valid(old)?old:valid(cached)?cached:null
  let origin=valid(old)?'项目已有':'共享缓存'
  if(!bytes){
   for(const dir of candidates(roots,project)){
    for(const filename of i===0?[names[i],'three.module.js']:i===1?[names[i],'THREE-LICENSE.txt']:[names[i],'addons/utils/BufferGeometryUtils.js']){
     let candidate
     try{candidate=load(dir,filename,1200000)}catch{continue}
     if(valid(candidate)){bytes=candidate;origin='本机项目';break}
    }
    if(bytes)break
   }
  }
  if(!bytes){
   ensure(online,'本机没有通过校验的 three@'+version+'，当前仅离线')
   bytes=await download('https://cdn.jsdelivr.net/npm/three@'+version+'/'+remote[i],signal)
   origin='公共下载'
  }
  ensure(valid(bytes),'Three.js SHA-256 不匹配 · '+names[i])
  if(!valid(cached)){
   try{publish(home,cacheKey,bytes,cached?hash(cached):null)}catch(e){if(!valid(load(home,cacheKey)))throw e}
  }
  if(need)files.push({key,old,data:bytes})
  sources.add(origin);artifacts.push({key,sha256:pins[i],origin})
 }
 const backup=transaction(project,home,files,signal)
 return {name:'three',version,origin:[...sources].join(' / '),changed:files.map(f=>f.key),artifacts,backup,entry:dest[0]}
}
