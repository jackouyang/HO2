// Local estimates guide intake; DSH and the inference server own the real token window.
const K=1024
export const windows=[8,16,32,64,128,256,512].map(n=>n*K)
export function capacityOf(c){
 // Only the fixed legacy profile is limited to 8K. Managed Studio Core reports its real capacity.
 if(c.legacy||c.owned&&!c.managed)return 8*K
 return Number.isSafeInteger(c.capacity)&&c.capacity>0?Math.min(c.capacity,512*K):8*K
}
export function preference(db){
 // Before Auto every profile had a numeric default. Keep that value for rollback.
 return db.contextMode==='manual'&&windows.includes(db.context)?db.context:'auto'
}
export function estimate(s=''){
 // Estimate mixed code and Chinese without a tokenizer or an extra model request.
 const bytes=Buffer.byteLength(s)
 return Math.ceil(bytes/2)
}
export function clip(s,n){
 if(!s||n<=0)return ''
 if(s.length<=n)return s
 const mark='\n…（中段省略）…\n'
 if(n<=mark.length+3)return '…'
 const head=Math.floor((n-mark.length)*.68)
 const tail=n-mark.length-head
 const left=s.slice(0,head).replace(/[\uD800-\uDBFF]$/,'')
 const right=s.slice(-tail).replace(/^[\uDC00-\uDFFF]/,'')
 return left+mark+right
}
export function fit(s,tokens){
 if(!s||tokens<1)return 0
 if(estimate(s)<=tokens)return s.length
 let lo=0,hi=s.length
 while(lo+1<hi){
  const mid=Math.floor((lo+hi)/2)
  if(estimate(clip(s,mid))<=tokens)lo=mid
  else hi=mid
 }
 return lo
}
export function recentTurns(history,mode){
 const turns=[]
 for(let i=history.length-1;i>=0&&turns.length<12;i--){
  const old=history[i]
  if(!old.answer||old.status==='cancelled')continue
  if(mode==='chat'&&old.mode!=='chat')break
  turns.push(old)
 }
 return turns
}
export function planContext(c,{mode,question='',attachment,history=[],memory='',bytes=0,files=0,selected=''}){
 const engineering=mode==='engineering',chat=mode==='chat'
 const auto=engineering||!windows.includes(c.context)
 const ceiling=Math.min(capacityOf(c),auto?Infinity:c.context)
 const turns=recentTurns(history,mode)
 const historySize=turns.reduce((sum,t)=>sum+estimate(t.question)+estimate(t.answer)+estimate(t.attachment?.text)+48,0)
 const current=estimate(question)+estimate(attachment?.name)+estimate(selected)
 const attached=estimate(attachment?.text)
 const output=c.options?.maxTokens||2048
 const overhead=chat?512:estimate(memory)+Math.min(Math.floor(ceiling*.375),engineering?6144:3072)+Math.min(2300,files*32)
 const reserve=mode==='develop'?16*K:mode==='ask'?8*K:engineering?24*K:0
 const tools=chat?0:Math.min(96*K,Math.ceil(bytes/4)+files*64)
 const prior=turns[0]
 const used=mode==='ask'&&prior?.mode==='ask'&&prior.model===c.selection?prior.meter?.used||0:0
 const need=current+attached+overhead+output+Math.max(reserve+tools+historySize,used+reserve)
 const budget=auto?Math.min(ceiling,windows.find(x=>x>=need)||512*K):ceiling
 const maxTokens=Math.min(output,Math.max(1,Math.floor(budget/3)),Math.max(256,budget-overhead-current))
 const free=Math.max(0,budget-current-overhead-maxTokens)
 const attachmentLimit=fit(attachment?.text,free)
 const historyBudget=Math.max(0,free-estimate(clip(attachment?.text,attachmentLimit)))
 return {budget,attachmentLimit,historyBudget,maxTokens,contextMode:auto?'auto':'manual'}
}
