// DSH Host plugin. No privileged HTTP endpoints, no access to the desktop bridge.
import {runtime} from './agent-runtime.mjs'
import {interactions} from './interaction.mjs'
import {excessiveRetry} from './tool-policy.mjs'
export const name='qset-project-channel'
export const inject=['agents','sessions','agentDefaultModel','sessionQuery']
export function apply(ctx){
 const send=message=>{if(process.connected)process.send(message,()=>{})}
 const controller=runtime(ctx)
 const sessions=new Set(), calls=new Map(), attempts=new Map()
 const owned=new Set(), chat=interactions(ctx,send,owned,calls)
 ctx.on('session/event',(session,event)=>{
  const {type,data:d}=event, sessionId=session.id
  try{
   let detail={}
   if(type==='turn/end'){
    chat.clear(sessionId)
    for(const [id,c] of calls)if(c.sessionId===sessionId)calls.delete(id)
   }
   if(type==='turn/start'||type==='turn/end')attempts.delete(sessionId)
   if(type==='tool/call'){
    calls.set(d.callId,{sessionId,name:d.name,args:d.arguments})
    detail={name:d.name,call:d.callId}
   }else if(type==='tool/result'){
    const id=d.message.toolCallId
    detail={name:calls.get(id)?.name||d.message.toolName,call:id,failed:!!d.message.isError}
    if(detail.failed)detail.problem=d.message.content?.find(c=>c.type==='text')?.text?.slice(0,400)
    calls.delete(id)
    const recent=attempts.get(sessionId)||[]
    attempts.set(sessionId,recent)
    if(excessiveRetry(recent,detail.name,detail.problem)){
     attempts.delete(sessionId)
     send({event:'stalled',sessionId,name:detail.name})
     setImmediate(()=>void controller.cancel({sessionId}).catch(()=>{}))
    }
   }else if(type==='assistant/message'){
    detail={text:d.message.content.filter(c=>c.type==='text').map(c=>c.text).join('').replace(/<think>[\s\S]*?<\/think>/gi,'').trim().slice(0,30000)}
   }else if(type==='turn/end')detail={reason:d.reason.kind,error:d.reason.error?.message?.slice(0,320)}
   else if(!['turn/start','user/message','session/created'].includes(type))return
   send({event:type,sessionId,...detail})
  }catch{} // Optional progress must not interrupt a session append.
 })
 const handler=async({id,op,args={}})=>{
  try{
   if(op==='end'){await Promise.allSettled([...sessions].map(id=>controller.flush(id)));process.emit('SIGTERM');return}
   let out
   if(op==='create'||op==='resume'){
    if(op==='resume'&&!args.sessionId)throw Error('工程会话不存在')
    out=await controller.open(op==='resume'?args.sessionId:undefined)
    sessions.add(out.sessionId)
   }else{
    const {sessionId}=args
    if(!sessions.has(sessionId))throw Error('未知工程会话')
    if(op==='prompt'){
     owned.add(sessionId)
     try{out=await controller.prompt({sessionId,content:[{type:'text',text:args.text}]})}
     catch(e){owned.delete(sessionId);chat.clear(sessionId);throw e}
    }else if(op==='reply')out=chat.reply(args)
    else if(op==='cancel')out=await controller.cancel({sessionId})
    else throw Error('未知工程操作')
   }
   send({id,out})
  }catch(e){send({id,error:String(e.message).slice(0,500)})}
 }
 process.on('message',handler)
 ctx.on('dispose',()=>process.off('message',handler))
 send({event:'online'})
}
