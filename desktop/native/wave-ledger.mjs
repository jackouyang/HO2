// Retrospective audit, independent of the game's choice of spawn schedule.
// Use instance IDs instead of inferring births, deaths or rewards from array length.
export function reconcile(frames,{expected=5,won=false}={}){
 const cohorts=new Map(),seen=new Map(),retired=new Set(),fail=new Set()
 let last=new Map(),previous=null,earned=0,kills=0,devices=0
 for(const f of frames){
  const [t,w,s,n,,,,,cores,,ids]=f
  if(!Array.isArray(ids)||!Number.isInteger(w)||ids.length!==n)throw Error('missing ID telemetry')
  const live=new Map(ids)
  if(live.size!==n)fail.add('duplicated identity')
  if(n&&!cohorts.has(w))cohorts.set(w,{index:w,born:0,dead:0,first:t,cleared:null,peak:0})
  if(n)cohorts.get(w).peak=Math.max(cohorts.get(w).peak,n)
  if(previous&&(w<previous[1]||w>previous[1]+1))fail.add('wave jump')
  for(const [id] of live){
   if(retired.has(id))fail.add('resurrection')
   if(seen.has(id)&&seen.get(id)!==w)fail.add('actor carried over')
   if(!seen.has(id)){cohorts.get(w).born++;seen.set(id,w)}
  }
  const lost=[...last].filter(([id])=>!live.has(id))
  for(const [id] of lost){
   const group=cohorts.get(seen.get(id))
   group.dead++;group.cleared=t;kills++;retired.add(id)
  }
  if(previous){
   const spent=Math.max(0,previous[8]-cores),gain=s-previous[2]
   devices+=spent;earned+=gain
   if(gain<0)fail.add('score loss')
   if(!spent&&gain>0&&!lost.length)fail.add('unowned reward')
   if(lost.length&&gain<=0)fail.add('unrewarded removal')
   if(!spent&&lost.length&&lost.every(([,pts])=>Number.isFinite(pts))&&gain!==lost.reduce((a,[,pts])=>a+pts,0))fail.add('reward mismatch')
  }
  last=live;previous=f
 }
 const waves=[...cohorts.values()]
 if(!won||waves.length!==expected||last.size||!waves.every((g,i)=>g.born===g.dead&&g.index===waves[0].index+i))fail.add('incomplete victory')
 return {waves,kills,devices,earned,errors:[...fail],verified:!fail.size}
}
