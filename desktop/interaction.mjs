import {randomUUID} from 'node:crypto'

// Reply on the original, live service request. Audit events are not requests.
export function interactions(ctx, send, owned, calls){
 const pending=new Map()
 function ask(req,kind,next){
  const sessionId=req.agent?.session?.id
  if(!owned.has(sessionId))return next()
  const requestId=randomUUID()
  const call=calls.get(req.callId)
  const args=call?.sessionId===sessionId&&call.name===req.toolName?call.args:null
  const data=kind==='question'?{questions:req.questions}:
   {tool:req.toolName,reason:req.reason,displayReason:req.displayReason,args}
  if(JSON.stringify(data).length>64000)throw Error('请求内容过长，无法完整展示，请拆分操作')
  if(kind==='approval'&&!args)return Promise.resolve('rejected')
  return new Promise((resolve,reject)=>{
   const finish=(value,error)=>{
    if(!pending.delete(requestId))return
    req.signal?.removeEventListener('abort',cancel)
    const result=error?'expired':kind==='approval'?value:value.answers.length?'answered':'skipped'
    send({event:'interaction-end',sessionId,requestId,result})
    if(error)reject(error)
    else resolve(value)
   }
   const cancel=()=>kind==='approval'?finish('cancelled'):finish(null,Error('问题已失效'))
   pending.set(requestId,{sessionId,cancel,reply:a=>{
    if(kind==='approval'){
     if(typeof a.allow!=='boolean')throw Error('请选择允许一次或拒绝')
     finish(a.allow?'allowed-once':'rejected')
     return
    }
    if(a.skip===true)return finish({answers:[]})
    if(!Array.isArray(a.answers)||a.answers.length!==req.questions.length)throw Error('请回答全部问题')
    const answers=req.questions.map((q,i)=>{
     const {id,selected,custom=''}=a.answers[i]||{}
     if(id!==q.id||!Array.isArray(selected)||typeof custom!=='string'||custom.length>5000||
       !selected.every(s=>q.options?.some(o=>o.label===s))||new Set(selected).size!==selected.length||
       (!q.multiSelect&&selected.length+Number(!!custom.trim())>1)||(!selected.length&&!custom.trim()))
      throw Error('请检查问题与选项')
     return {id,selected,...custom.trim()?{custom:custom.trim()}:{}}
    })
    finish({answers})
   }})
   if(req.signal?.aborted)return cancel()
   req.signal?.addEventListener('abort',cancel,{once:true})
   send({event:'interaction',sessionId,requestId,kind,...data})
  })
 }
 ctx.on('user-questions/request',(req,next)=>ask(req,'question',next),{prepend:true})
 ctx.on('approval/request',(req,next)=>ask(req,'approval',next),{prepend:true})
 function clear(sessionId){
  for(const p of pending.values())if(!sessionId||p.sessionId===sessionId)p.cancel()
 }
 ctx.on('dispose',()=>clear())
 return {clear,reply(a){
  const p=pending.get(a.requestId)
  if(!p||p.sessionId!==a.sessionId)throw Error('请求已结束')
  p.reply(a)
  return true
 }}
}
