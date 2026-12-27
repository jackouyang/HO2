// Re-test an ambiguous oblique approach along a face normal. Never turn
// observed penetration into a pass. Separate lateral sliding from tunnelling.
import {state} from './arena.mjs'
import {join} from 'node:path'
import fs from 'node:fs'
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x))
export async function contact(open,root,dir,collision,signal){
 fs.mkdirSync(dir,{recursive:true})
 if(collision.crossed||!collision.wall)return {verdict:collision.crossed?'penetration':'unknown'}
 const {lo,hi}=collision.wall
 const w=await open(root,1280,720),{p,wait,snap}=w
 const out={lo,hi,verdict:'inconclusive',frames:[],errors:w.faults}
 const started=Date.now()
 const check=()=>{signal?.throwIfAborted();if(Date.now()-started>16500)throw Error('contact timeout')}
 let x=640,y=360,k=.002
 try{
  await wait(600);await p.locator('#start').click({timeout:2300});await wait(520)
  await p.mouse.move(x,y);await wait(80)
  const start=await state(p)
  if(!start.locked||!start.active)throw Error('missing pointer lock')
  const same=await p.evaluate(async({lo,hi})=>{
   const {G}=await import('./entry.js')
   return G.colliders.some(c=>{
    const b=c.box||c
    return b.min&&b.max&&b.min.toArray().every((n,i)=>Math.abs(n-lo[i])<.01&&Math.abs(b.max.toArray()[i]-hi[i])<.01)
   })
  },{lo,hi})
  if(!same)throw Error('obstacle changed after restart')
  const axis=[0,2].sort((a,b)=>Math.abs((lo[b]+hi[b])/2-start.pos[b])-Math.abs((lo[a]+hi[a])/2-start.pos[a]))[0]
  const lateral=2-axis
  const mid=(lo[lateral]+hi[lateral])/2
  const side=start.pos[axis]<lo[axis]?1:-1
  const turn=async(dim,sign)=>{
   const target=dim===0?-sign*Math.PI/2:sign===1?Math.PI:0
   for(let i=0;i<5;i++){
    check()
    const s=await state(p),delta=wrap(s.yaw-target)
    if(Math.abs(delta)<.006)return
    const dx=Math.round(delta/k)
    await p.mouse.move(x+=dx,y,{steps:4});await wait(90)
    const observed=wrap(s.yaw-(await state(p)).yaw)/dx
    if(observed>.0002&&observed<.01)k=observed
   }
   throw Error('cannot align')
  }
  const press=async fn=>{await p.keyboard.down('w');try{await fn()}finally{await p.keyboard.up('w')}}
  const diff=mid-start.pos[lateral]
  if(Math.abs(diff)>.3){
   await turn(lateral,Math.sign(diff))
   await press(async()=>{
    while(true){
     check();await wait(28)
     const s=await state(p)
     if((mid-s.pos[lateral])*Math.sign(diff)<.48)break
    }
   })
   await wait(430)
  }
  await turn(axis,side)
  const close=()=>out.frames.slice(-6).every(f=>f.gap>=0&&f.gap<.82&&f.insideSpan)
  const gap=pos=>side*((side>0?lo:hi)[axis]-pos[axis])
  const initial=gap((await state(p)).pos)
  if(initial<1)throw Error('no approach distance')
  await press(async()=>{
   for(;;){
    check();await wait(55)
    const s=await state(p),d=gap(s.pos),v=s.pos[lateral]
    if(!s.active||!s.locked)throw Error('session interrupted')
    const insideSpan=v>lo[lateral]&&v<hi[lateral]
    out.frames.push({t:s.time,pos:s.pos,gap:d,insideSpan})
    if(!insideSpan)break
    if(d<-.02){out.verdict='penetration';break}
    if(out.frames.length>6&&close()&&Math.abs(out.frames.at(-6).gap-d)<.03){out.verdict='blocked';break}
   }
  })
  await snap(join(dir,'face.jpg'))
  await p.keyboard.down('s');await wait(480);await p.keyboard.up('s')
  const back=gap((await state(p)).pos)
  out.reverse=back-out.frames.at(-1).gap
  if(out.verdict==='blocked'&&(out.reverse<.25||out.errors.length))out.verdict='inconclusive'
 }catch(e){out.error=e.message}
 finally{await w.close();fs.writeFileSync(join(dir,'contact.json'),JSON.stringify(out,null,2))}
 return out
}
