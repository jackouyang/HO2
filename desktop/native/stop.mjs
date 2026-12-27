// A finite-horizon stopping rule, optimal only for this discrete utility model.
// A success recovers the specified value. Failures update a beta prior and
// consume resources. A real outcome always starts a fresh decision.
export function valueOfTrying(n,gain,cost,wins=0,losses=0){
 if(!n)return 0
 const p=(2+wins)/(4+wins+losses)
 return p*gain+(1-p)*Math.max(0,valueOfTrying(n-1,gain,cost,wins,losses+1))-cost
}
export function decide({hard,ratings=[],target=4,remaining,step,reserve={},limit=2,
 wins=0,losses=0,stale=0,cycle=false,actionable=true,risk=.12}){
 if(!Number.isInteger(limit)||limit<0||limit>36||![wins,losses,stale].every(x=>Number.isInteger(x)&&x>=0)||
  !Number.isFinite(risk)||risk<0||!ratings.every(x=>Number.isFinite(x)&&x>=0&&x<=5))throw Error('invalid observation')
 let horizon=limit,pressure=0
 for(const k of Object.keys(step)){
  const free=remaining[k]-(reserve[k]??0)
  if(!Number.isFinite(free)||!Number.isFinite(step[k])||step[k]<=0)throw Error('invalid budget '+k)
  horizon=Math.min(horizon,Math.max(0,Math.floor(free/step[k])))
  pressure=Math.max(pressure,step[k]/Math.max(1,free))
 }
 const gap=ratings.reduce((n,x)=>n+Math.max(0,target-x),0)
 const gain=hard?gap:8
 const cost=.18+Math.min(2,pressure)*1.3+risk
 const net=valueOfTrying(horizon,gain,cost,wins,losses)
 const result=(action,why)=>({action,why,hard,ratings,gap,horizon,gain,cost,probability:(2+wins)/(4+wins+losses),net,remaining,step,reserve,stale})
 const stop=why=>result(hard?'deliver':'blocked',why)
 if(cycle)return stop('cycle')
 if(hard&&!gap)return stop('satisfied')
 if(!horizon)return stop('reserve')
 if(!actionable)return stop('no-evidence')
 if(stale>=3||hard&&stale>=2)return stop('plateau')
 if(net<=0)return stop('marginal-cost')
 return result(hard?'polish':stale>=2?'redirect':'repair','positive-value')
}
export function dominates(next,prior){
 return next.length===prior.length&&next.every((v,i)=>v>=prior[i])&&next.some((v,i)=>v>prior[i])
}
