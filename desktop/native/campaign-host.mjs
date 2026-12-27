// Stable entry. Post-validation never changes the submitted game or issues
// a release. It can distinguish a control convention from a game failure.
import fs from 'node:fs'
import {join} from 'node:path'
import {session,rates} from './five-probe.mjs'
import {reconcile} from './wave-ledger.mjs'
import {run as build} from './campaign-next.mjs'
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
export function angles(order,[x,y,z]){
 if(order==='XYZ'){
  const sign=z>0?-1:1
  return [Math.atan2(-x,sign*Math.hypot(y,z)),Math.atan2(sign*y,-sign*z)]
 }
 return [Math.atan2(-x,-z),Math.atan2(y,Math.hypot(x,z))]
}
export async function playThrough({io,root,signal,logs},maxMs=78000){
 const rev=io.stamp(root)
 fs.mkdirSync(logs,{recursive:true})
 const result=await session(io.open,root,signal,async({see,p,wait,fire,frames,snap})=>{
  const start=Date.now(),end=start+maxMs,trace=[]
  let x=960,y=540,sensitivity=.002,stale=0,prior
  await p.mouse.down({button:'right'})
  const pose=async()=>p.evaluate(async()=>{const {G}=await import('./entry.js');return G.camera.rotation.toArray()})
  while(Date.now()<end){
   const s=await see()
   trace.push([s.time,s.wave,s.score,s.hp,s.energy,s.actors.length,s.active])
   if(!s.active||!s.locked||s.actors.length>36)break
   if(!s.actors.length){await wait(110);continue}
   if(s.energy<15)await p.keyboard.press('r')
   const subject=s.actors[0],sig=subject.id+'-'+subject.hp
   if(prior===sig)stale++
   else stale=0
   prior=sig
   if(stale>5){
    await p.keyboard.down('d');await wait(510);await p.keyboard.up('d');stale=0
   }
   const diff=subject.pos.map((v,k)=>v-s.cam[k])
   const [pitch,yaw,,order]=await pose()
   const [ty,tp]=angles(order,diff)
   const mx=Math.round(wrap(yaw-ty)/sensitivity),my=Math.round((pitch-tp)/sensitivity)
   await p.mouse.move(x+=mx,y+=my,{steps:3});await wait(65)
   const curr=await pose(),scale=wrap(yaw-curr[1])/mx
   if(Math.abs(mx)>12&&scale>.0001&&scale<.012)sensitivity=scale
   await fire(210)
  }
  const s=await see(),samples=await frames(),text=(await p.locator('body').innerText()).slice(0,240)
  const won=!s.active&&s.hp>0&&s.score>0&&/胜利|成功|完成|通关|victory|won/i.test(text)&&!/失败|defeat/i.test(text)
  fs.writeFileSync(join(logs,'frames.json'),JSON.stringify(samples))
  fs.writeFileSync(join(logs,'inputs.json'),JSON.stringify(trace))
  await snap(join(logs,'end.jpg'))
  return {revision:rev,won,text,score:s.score,hp:s.hp,elapsed:Date.now()-start,order:(await pose())[3],perf:rates(samples),audit:reconcile(samples,{won})}
 })
 if(rev!==io.stamp(root))throw Error('changed during review')
 fs.writeFileSync(join(logs,'result.json'),JSON.stringify(result,null,2))
 return result
}
export async function run(opts){
 await build(opts)
 const remaining=420000-(Date.now()-opts.start)
 if(remaining<87000||opts.signal.aborted)return
 const trial=opts.io.rows(join(opts.logs,'decisions.jsonl')).findLast(t=>t.test==='combat'&&t.candidate===opts.io.stamp(opts.root))
 if(!trial?.r.win||trial.r.errors?.includes('extra spawn'))return playThrough({...opts,logs:join(opts.logs,'adjudication')})
}
