import {createHash} from 'node:crypto'
const hash=x=>createHash('sha256').update(x).digest('hex')
import {patch} from '../product/team.mjs'
const product=name=>/\.(js|html|css)$/.test(name)
// Exclude mutable test data and docs. Keep whitespace inside source literals intact.
export const fingerprint=files=>hash(JSON.stringify(Object.keys(files).filter(product).sort().map(f=>[f,hash(files[f])])))
export class Trail {
 seen=new Map()
 blocks=0
 remember(files,turn,reason){
  const key=fingerprint(files)
  if(!this.seen.has(key))this.seen.set(key,{turn,reason})
  else this.seen.get(key).reason=reason
  return key
 }
 propose(files,calls,allowed){
  const next={...files},errors=[]
  for(const c of calls){
   try{
    const op=c.function.name,arg=JSON.parse(c.function.arguments),f=arg.name
    if(!allowed.includes(f)||!product(f)||!['edit_file','write_file'].includes(op))throw Error('out of scope')
    const s=op==='edit_file'?patch(next[f],[arg]):arg.content
    if(typeof s!=='string'||s.length>60000||!s.trim())throw Error('invalid content')
    next[f]=s
   }catch(e){errors.push(e.message.slice(0,120))}
  }
  const changed=Object.keys(next).filter(f=>files[f]!==next[f])
  const key=fingerprint(next),previous=this.seen.get(key)
  const blocked=!!previous&&changed.length>0
  if(blocked)this.blocks++
  // Check the combined change: undoing one edit as part of a new solution is fine.
  // Write novel file versions first to avoid passing through an old failed state.
  const rank=f=>this.seen.has(fingerprint({...files,[f]:next[f]}))?1:0
  const edits=blocked||errors.length?[]:changed.sort((a,b)=>rank(a)-rank(b)).map(name=>({name,content:next[name]}))
  return {key,previous,blocked,errors,edits,changed}
 }
}
export function issues(groups){
 return Object.entries(groups).filter(([,g])=>g?.length).map(([group,items])=>({
  group,count:items.length,fields:[...new Set(items.flatMap(i=>i.delta?.map(d=>d.field)||[i.kind||i.group||i.width||'']))]
 }))
}
export function historyForFix(rows){
 return rows.filter(r=>r.stage==='patch'&&r.kind==='product').slice(-4).map(r=>({
  files:r.changes.map(c=>c.name),diagnosis:r.diagnosis?.slice(0,160),result:r.blocked||r.after.slice(0,8)
 }))
}
