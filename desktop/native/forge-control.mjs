// Shared, fail-closed model budget for a single Forge run. A missing usage
// event consumes its entire reservation. A retry is a new reservation.
export const defaults=Object.freeze({ms:7200000,output:300000})
export class Limit extends Error {
 constructor(reason){super(reason);this.code='FORGE_LIMIT'}
}
export class Allowance{
 constructor({output=defaults.output,ms=defaults.ms,start=Date.now()}={}){
  if(![ms,output].every(n=>Number.isSafeInteger(n)&&n>0))throw Error('invalid Forge limits')
  this.deadline=start+ms;this.limit=output;this.spent=0;this.unknown=0;this.busy=0
 }
 get left(){return this.limit-this.spent}
 get time(){return Math.max(0,this.deadline-Date.now())}
 grant(want){
  if(this.busy)throw Error('concurrent Forge calls')
  if(!this.time||this.left<128)throw new Limit('到达时间或输出预算上限')
  if(!Number.isSafeInteger(want)||want<1)throw Error('invalid request size')
  this.busy=Math.min(this.left,want);this.spent+=this.busy
  return this.busy
 }
 settle(count){
  const max=this.busy
  if(!max)throw Error('no reservation')
  this.busy=0
  if(!Number.isSafeInteger(count)||count<0){this.unknown++;return}
  this.spent+=count-max
  if(count>max){this.spent=Math.max(this.spent,this.limit);throw new Limit('模型报告用量超过授权，停止请求')}
 }
}
export async function capabilities(port,model,signal){
 if(!Number.isInteger(+port)||port<1||port>65535)throw Error('bad local port')
 const ctrl=AbortSignal.timeout(4000)
 let h
 try{
  const r=await fetch('http://127.0.0.1:'+port+'/health',{redirect:'error',signal:signal?AbortSignal.any([ctrl,signal]):ctrl})
  if(r.ok)h=await r.json()
 }catch{signal?.throwIfAborted()}
 if(h?.model&&h.model!==model)throw Error('模型已切换，请刷新连接')
 return {images:(h?.images??h?.vision)===true,context:h?.max_context,loaded:h?.loaded,model:h?.model}
}
// Generation always leaves time for an observed build and offline packaging.
export async function finishBuild(engine,best){
 const budget=engine.model.budget
 for(const [method,options] of [['repair',{}],['polish',{}],['repair',{rounds:5,patience:3}]]){
  if(budget&&(budget.time<60000||budget.left<256)){
   engine.log({event:'reserve',method,left:budget.left});break
  }
  try{best=await engine[method](best,options)}
  catch(e){
   engine.signal?.throwIfAborted()
   if(e.code!=='FORGE_LIMIT'&&method!=='polish')throw e
   engine.log({event:'stage-stop',method,reason:e.message})
   if(e.code==='FORGE_LIMIT')break
  }
 }
 return best
}
