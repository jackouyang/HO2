import {dirname,join,relative,parse} from 'node:path'
import {lstatSync,readFileSync,realpathSync,mkdirSync,writeFileSync,renameSync,unlinkSync,existsSync,copyFileSync,constants} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {ensure,hash,directory,within} from '../workspace.mjs'

export const sharedRoot='F:\\HO2\\Shared'
export const shelves=['Libraries','Runtimes','Assets','Tools','Knowledge']
export const stat=p=>lstatSync(p,{throwIfNoEntry:false})
export function plainFolder(path,create=false){
 const base=parse(path).root
 ensure(/^F:\\$/i.test(base),'共享资源限定在 F 盘')
 let at=base
 for(const part of relative(base,path).split('\\')){
  at=join(at,part)
  if(!stat(at)&&create)mkdirSync(at,{recursive:true})
  const s=stat(at)
  ensure(s&&s.isDirectory()&&!s.isSymbolicLink()&&realpathSync(at).toLowerCase()===at.toLowerCase(),'目录不存在或含链接 · '+at)
 }
 return at
}
export function file(root,key){
 ensure(typeof key==='string'&&key.length<=230&&key.split('/').every(p=>/^[\p{L}\p{N}_@-][\p{L}\p{N}_@. ()+-]*$/u.test(p)&&!/[ .]$/.test(p)&&!/^(?:con|com\d|lpt\d|nul|prn|aux)(?:\.|$)/i.test(p)),'无效的资源相对路径')
 const path=join(root,key)
 ensure(within(root,path),'资源越界')
 let p=root
 for(const segment of key.split('/')){
  p=join(p,segment)
  const st=stat(p)
  if(st)ensure(!st.isSymbolicLink()&&(p===path?st.isFile()&&st.nlink===1:st.isDirectory()),'不读写链接或特殊文件 · '+key)
 }
 return path
}
export function load(root,key,max=8388608){
 const path=file(root,key),st=stat(path)
 if(!st)return null
 ensure(st.size<=max,'资源文件过大 · '+key)
 return readFileSync(path)
}
export function vault(home=sharedRoot){
 plainFolder(home,true)
 for(const dir of [...shelves,'Receipts','Backups','Staging'])plainFolder(join(home,dir),true)
 return home
}
export function publish(root,key,data,old=null){
 const path=file(root,key)
 plainFolder(dirname(path),true)
 const tmp=path+'.'+randomUUID()+'.part'
 writeFileSync(tmp,data,{flag:'wx',flush:true})
 try{
  ensure(hash(readFileSync(tmp))===hash(data),'写入校验不一致')
  if(old===null)copyFileSync(tmp,file(root,key),constants.COPYFILE_EXCL)
  else{
   ensure(hash(load(root,key))===old,'内容已改变，未覆盖 · '+key)
   renameSync(tmp,path)
  }
 }finally{if(existsSync(tmp))unlinkSync(tmp)}
}
export function putJSON(root,key,value){
 const prior=load(root,key)
 publish(root,key,JSON.stringify(value,null,2),prior?hash(prior):null)
}
export function transaction(project,home,files,signal){
 const changes=[],batch=randomUUID()
 try{
  for(const {key,data,old} of files){
   signal.throwIfAborted()
   ensure(directory(project)===project,'项目目录发生变化')
   const path=file(project,key)
   if(old)publish(home,'Backups/'+batch+'/'+key,old)
   publish(project,key,data,old?hash(old):null)
   changes.push({key,old,data})
   ensure(hash(readFileSync(path))===hash(data),'资源落盘校验失败')
  }
 }catch(e){
  for(const {key,old,data} of changes.reverse()){
   try{
    if(hash(load(project,key))!==hash(data))continue
    if(old)publish(project,key,old,hash(data))
    else unlinkSync(file(project,key))
   }catch{}
  }
  throw e
 }
 return changes.some(c=>c.old)?join(home,'Backups',batch):undefined
}
