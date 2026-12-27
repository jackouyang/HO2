// Protect downstream work in all three currencies. Nothing is charged on estimates.
export const limit={tokens:26000,calls:36,ms:420000}
const reserve={
 vision:[750,1,15000], build:[8100,16,115000], repair:[2300,4,48000], recompute:[4900,12,81000],
 predict:[2600,6,48000], 'read-layout':[1900,4,34000],
 correction:[1100,3,23000], recheck:[650,1,15000], report:[0,0,0]
}
export function permit(stage,used,requested=8192){
 const [tokens,calls,ms]=reserve[stage]
 const free={tokens:limit.tokens-used.tokens-tokens,calls:limit.calls-used.calls-calls,ms:limit.ms-used.ms-ms}
 if(free.calls<1||free.tokens<64||free.ms<1000)throw Error('insufficient '+stage+' budget, release blocked')
 return {stage,used,reserved:{tokens,calls,ms},free,cap:Math.min(8192,requested,free.tokens),timeout:Math.min(120000,free.ms)}
}
export function account(entries,start){
 const complete=entries.filter(x=>x.usage)
 if(entries.length!==2*complete.length||complete.some((x,i)=>x.id!==i+1||!Number.isSafeInteger(x.usage.completion_tokens)||x.usage.completion_tokens<0))throw Error('missing usage')
 return {calls:complete.length,tokens:complete.reduce((n,x)=>n+x.usage.completion_tokens,0),ms:Date.now()-start}
}
