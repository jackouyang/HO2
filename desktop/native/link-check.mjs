// Run in an isolated Node process with --experimental-vm-modules. Link only, never evaluate generated code.
import {SourceTextModule} from 'node:vm'
import {readFileSync} from 'node:fs'
const modules=new Map()
try{
 const sources=JSON.parse(readFileSync(0,'utf8'))
 let current
 for(const [name,src] of Object.entries(sources)){
  current=name
  try{modules.set(name,new SourceTextModule(src,{identifier:name}))}
  catch(e){throw Error(name+' '+e.message)}
 }
 const edges=[]
 for(const m of modules.values())if(m.status==='unlinked')await m.link((path,from)=>{
  const file=path.startsWith('./')&&path.slice(2)
  if(!modules.has(file))throw Error(from.identifier+' unresolved import '+path)
  edges.push([from.identifier,file])
  return modules.get(file)
 })
 console.log(JSON.stringify({ok:true,edges}))
}catch(e){console.log(JSON.stringify({ok:false,error:e.message.slice(0,500)}))}
