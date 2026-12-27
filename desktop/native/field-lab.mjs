import fs from 'node:fs'
import {join} from 'node:path'
import {session,stress as one,issues as baseIssues,rates} from './five-probe.mjs'
import {lighting,lit} from './arena.mjs'

export async function exposure(open,root,dir,signal){
 fs.mkdirSync(dir,{recursive:true})
 return session(open,root,signal,async({p,see,snap,aim})=>{
  const visual=[],s=await see()
  visual.push(await lighting(p,await snap(join(dir,'spawn.jpg'))))
  await aim([s.cam[0]+12,s.cam[1],s.cam[2]-10])
  visual.push(await lighting(p,await snap(join(dir,'angle.jpg'))))
  return {visual,issues:visual.every(lit)?[]:['lighting']}
 })
}
export async function survival(open,root,dir,signal){
 fs.mkdirSync(dir,{recursive:true})
 return session(open,root,signal,async({p,wait,see})=>{
  const init=await see(),ticks=[]
  const started=Date.now()
  while(Date.now()-started<24500){
   const q=await p.evaluate(async()=>{
    const {G}=await import('./entry.js')
    return [G.player.health,G.player.shield,G.active,G.enemies.map(e=>[e.mesh.id,e.dmg??e.damage??null,Math.round(e.mesh.position.distanceTo(G.player.pos)*10)/10])]
   })
   ticks.push(q)
   if(!q[2]||q[3].some(([id,d])=>d===0&&ticks[0][3].some(([i,a])=>i===id&&a>0)))break
   await wait(360)
  }
  fs.writeFileSync(join(dir,'defense.json'),JSON.stringify(ticks))
  const start=ticks[0],last=ticks.at(-1)
  const weakened=last[3].some(([id,d])=>d===0&&start[3].some(([i,a])=>i===id&&a>0))
  const near=ticks.slice(-10).every(t=>t[3].some(x=>x[2]<3))
  const stalled=last[2]&&near&&ticks.length>10&&ticks.at(-10)[0]===last[0]&&ticks.at(-10)[1]===last[1]
  return {start,last,weakened,stalled,elapsed:Date.now()-started}
 })
}
export async function stress(open,root,dir,signal){
 const r=await one(open,root,dir,signal)
 if(!r.destroyed||r.faults.length||r.cores.length<2)return r
 const more=await session(open,root,signal,async({p,objects,see,aim,fire,wait,frames})=>{
  const start=await objects(),b=(await frames()).length,steps=[]
  for(const c of start.cores.slice(0,7)){
   if((await see()).energy<16)await p.keyboard.press('r')
   await aim(c.pos)
   await fire(235);await wait(90)
   const s=await see()
   steps.push([s.score,s.energy,(await objects()).cores.length])
   if(!s.active)break
  }
  await wait(850)
  const f=(await frames()).slice(b)
  fs.writeFileSync(join(dir,'cluster.json'),JSON.stringify(f))
  return {perf:rates(f),steps}
 })
 r.single=r.perf;r.cluster=more
 r.faults.push(...more.faults)
 if(more.perf.worst>r.perf.worst||more.perf.draws>r.perf.draws)r.perf=more.perf
 return r
}
export function findings(test,r){
 const a=baseIssues(test==='exposure'?'drive':test,r)
 if(test==='survival'&&(r.weakened||r.stalled))a.push('defense')
 if(test==='stress'&&r.cluster&&[r.single,r.cluster.perf].some(perf=>baseIssues('perf',{perf}).includes('performance'))&&!a.includes('performance'))a.push('performance')
 return a
}
// Keep completed JSON edits even if the model ran out of budget mid-array.
// Never apply a truncated string. The whole result must link and be replayed.
export function editsFrom(text){
 const data=[]
 for(const m of text.matchAll(/\{(?:[^{}"\\]|"(?:[^"\\]|\\.)*")*\}/gs)){
  try{const item=JSON.parse(m[0]);if(['find','replace','name'].every(k=>typeof item[k]==='string'))data.push(item)}catch{}
 }
 return data.slice(0,20)
}
