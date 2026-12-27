import {join,dirname,resolve,relative,isAbsolute,basename} from 'node:path'
import {readFileSync,writeFileSync,existsSync,realpathSync,renameSync,mkdirSync,lstatSync,readdirSync,unlinkSync} from 'node:fs'
import {randomUUID,createHash} from 'node:crypto'
export const hash=s=>createHash('sha256').update(s).digest('hex')
export const read=p=>readFileSync(p,'utf8')
export const json=p=>JSON.parse(read(p))
export function ensure(b,s){if(!b)throw Error(s)}
export function save(p,obj){
 mkdirSync(dirname(p),{recursive:true})
 const tmp=p+'.'+randomUUID()+'.tmp'
 writeFileSync(tmp,JSON.stringify(obj,null,2),{flag:'wx',flush:true})
 // Windows readers may briefly hold a share lock. Never unlink the last good checkpoint.
 try{
  for(let n=0;;n++){
   try{renameSync(tmp,p);break}
   catch(e){
    if(n>=5||!['EPERM','EBUSY','EACCES'].includes(e.code))throw e
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,10*2**n)
   }
  }
 }catch(e){try{unlinkSync(tmp)}catch{};throw e}
}
export const within=(parent,p)=>{const x=relative(parent,p);return !isAbsolute(x)&&x!=='..'&&!x.startsWith('..\\')}
export const directory=p=>{
 ensure(typeof p==='string'&&/^F:[\\/]/i.test(p)&&!p.includes(':' ,2),'只支持 F 盘项目')
 const root=realpathSync(p)
 ensure(/^F:\\./i.test(root)&&lstatSync(root).isDirectory(),'请选择 F 盘的项目子目录')
 return root
}
const skip=/^(node_modules|build|dist|vendor|coverage|__pycache__|target|bin|obj|\.git|\.venv|\.qset-local|secrets?|credentials?|private|keys?|logs?)$/i
const ext=/\.(?:[cm]?[jt]sx?|json|html?|css|md|txt|toml|yaml|yml|py|rs|go|java|c|cpp|cs|h|hpp|sh|ps1|vue|svelte|php|sql|xml|scss)$/i
export const allowed=key=>typeof key==='string'&&key.length<=210&&ext.test(key)&&!/(?:secret|token|credential|password|private[-_]?key|^auth\.json$|^config\.local)/i.test(basename(key))&&key.split('/').every(k=>/^[\p{L}\p{N}_@-][\p{L}\p{N}_@. ()+-]*$/u.test(k)&&!skip.test(k)&&!/[. ]$/.test(k)&&!/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)/i.test(k))
export function safe(root,key){
 ensure(allowed(key),'路径或文件类型不在授权范围')
 const dest=join(root,key)
 ensure(within(root,dest),'路径越界')
 let p=root
 for(const seg of key.split('/')){
  p=join(p,seg)
  const st=lstatSync(p,{throwIfNoEntry:false})
  if(st)ensure(!st.isSymbolicLink()&&(st.isDirectory()||st.isFile()&&st.nlink===1)&&within(root,realpathSync(p)),'不能读写链接或特殊文件')
 }
 return dest
}
const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true})
export function textFile(p){
 const buf=readFileSync(p)
 ensure(buf.length<=256*1024&&!buf.includes(0),'仅支持 256 KiB 以内的 UTF-8 文本')
 return decoder.decode(buf)
}
export function scan(root,{namesOnly=false}={}){
 const names=[]
 let skipped=0,bytes=0,visited=0
 function walk(d,prefix){
  for(const f of readdirSync(d,{withFileTypes:true})){
   if(++visited>6000)throw Error('目录较大，请选择更小的源码子目录')
   if(f.name.startsWith('.')||f.isSymbolicLink()||skip.test(f.name)){skipped++;continue}
   const key=prefix+f.name,p=join(d,f.name)
   if(f.isDirectory()){if(prefix.split('/').length<10)walk(p,key+'/');else skipped++;continue}
   if(!f.isFile()||!allowed(key)){skipped++;continue}
   const st=lstatSync(p)
   if(st.nlink!==1||st.size>262144){skipped++;continue}
   if(!namesOnly)try{textFile(p)}catch{skipped++;continue}
   bytes+=st.size
   ensure(bytes<=12*1024*1024&&names.length<400,'首版支持 400 个源文件、合计 12 MiB，请选择源码子目录')
   names.push(key)
  }
 }
 walk(root,'')
 return {names:names.sort(),skipped,bytes}
}
export function snapshot(root,dir){
 const result=scan(root)
 for(const name of ['base','work'])mkdirSync(join(dir,name),{recursive:true})
 for(const k of result.names){
  const content=textFile(safe(root,k))
  for(const name of ['base','work']){
   const file=join(dir,name,k)
   mkdirSync(dirname(file),{recursive:true})
   writeFileSync(file,content,{flag:'wx'})
  }
 }
 return result
}
function current(root,k){
 const file=safe(root,k)
 return existsSync(file)?textFile(file):null
}
export const nodeTest=key=>/(?:^|\/)(?:[^/]+\.(?:test|spec)|test)\.[cm]?js$/i.test(key)
export const protectedTest=key=>key.toLowerCase().endsWith('.qtest.js')||nodeTest(key)
export function changes(dir){
 const [base,work]=['base','work'].map(s=>join(dir,s))
 const keys=new Set([...scan(base).names,...scan(work).names])
 const delta=[]
 for(const key of keys){
  const before=current(base,key),after=current(work,key)
  if(before===after)continue
  ensure(after!==null,'不支持自动删除文件')
  ensure(!nodeTest(key),'本轮不能新增或改写 Node 测试入口')
  ensure(!protectedTest(key)||before===null,'已有验收测试不能改写')
  delta.push({key,before,after})
 }
 return delta
}
export function manifest(delta){
 return delta.map(({key,before,after})=>({key,from:before===null?null:hash(before),to:hash(after)}))
}
export const signature=delta=>hash(JSON.stringify(manifest(delta)))
export function promote(root,delta,expected,undo=false){
 ensure(delta.length&&expected===signature(delta),'候选版本已改变，请重新验收')
 ensure(directory(root)===root,'项目目录已改变')
 const ops=delta.map(d=>({key:d.key,from:undo?d.after:d.before,to:undo?d.before:d.after}))
 const check=({key,from})=>ensure(current(root,key)===from,'项目内容已变更，已停止写入 · '+key)
 ops.forEach(check)
 const committed=[]
 function replace(key,content){
  const path=safe(root,key)
  if(content===null){unlinkSync(path);return}
  mkdirSync(dirname(path),{recursive:true})
  const tmp=path+'.'+randomUUID()+'.tmp'
  writeFileSync(tmp,content,{flag:'wx',flush:true})
  try{renameSync(tmp,path)}finally{if(existsSync(tmp))unlinkSync(tmp)}
 }
 try{
  for(const op of ops){check(op);replace(op.key,op.to);committed.push(op)}
 }catch(e){
  for(const op of committed.reverse())if(current(root,op.key)===op.to)replace(op.key,op.from)
  throw e
 }
}
export function diff(before,after){
 const lines=t=>t===null?[]:t.split('\n')
 const a=lines(before),b=lines(after)
 let i=0,j=0
 const out=[]
 if(a.length*b.length>800000||a.length+b.length>5000)return {large:true,before,after}
 const d=Array.from({length:a.length+1},()=>new Uint16Array(b.length+1))
 for(i=a.length-1;i>=0;i--)for(j=b.length-1;j>=0;j--)d[i][j]=a[i]===b[j]?d[i+1][j+1]+1:Math.max(d[i+1][j],d[i][j+1])
 i=0;j=0
 while(i<a.length||j<b.length){
  if(i<a.length&&j<b.length&&a[i]===b[j])out.push([' ',i+1,j+1,a[i++]]),j++
  else if(i<a.length&&(j===b.length||d[i+1][j]>=d[i][j+1]))out.push(['-',i+1,'',a[i++]])
  else out.push(['+','',j+1,b[j++]])
 }
 return {lines:out}
}
