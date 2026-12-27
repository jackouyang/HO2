// This boundary controls the host's HTTP model requests. Shell programs have their own DSH policies.
import {localTools} from './tool-policy.mjs'
import {thinkingOptions} from './studio.mjs'
import {observeRate} from './tps.mjs'
const request=globalThis.fetch, endpoint=process.env.QSET_ENDPOINT
globalThis.fetch=async (input,init)=>{
 const req=new Request(input,init)
 if(req.url!==endpoint+'/chat/completions'||req.method!=='POST')throw Error('当前工程仅启用本机 Studio 推理，未启用外部 HTTP 服务')
 const data=await req.json()
 if(data.model!==process.env.QSET_MODEL)throw Error('当前工程模型与 Studio 不一致')
 const headers=new Headers(req.headers)
 headers.delete('content-length')
 Object.assign(data,thinkingOptions(process.env.QSET_THINKING))
 const paused=localTools(data)
 const tools=(data.tools||[]).map(t=>t.function?.name).filter(Boolean)
 const step=crypto.randomUUID()
 const send=m=>{if(process.connected)process.send(m,()=>{})}
 // Paths mentioned in recent write requests, not proof that the edit landed.
 const files=[]
 for(const m of data.messages.slice(-8)){
  if(m.role!=='assistant')continue
  for(const call of m.tool_calls||[]){
   if(!['edit','write'].includes(call.function?.name))continue
   try{
    const a=JSON.parse(call.function.arguments)
    const path=a.file_path||a.path||a.filePath
    if(typeof path==='string'&&path.length<260)files.push(path)
   }catch{}
  }
 }
 if(files.length)send({event:'paths',files})
 send({event:'model',tools,step,paused})
 const r=await request(req.url,{method:'POST',headers,signal:req.signal,redirect:'error',body:JSON.stringify(data)})
 return observeRate(r,(tps,estimated)=>send({event:'rate',tps,estimated,step}))
}
