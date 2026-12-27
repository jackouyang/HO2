// Read-only Three.js telemetry. Only mouse and keyboard drive the game.
import fs from 'node:fs'
import {join} from 'node:path'
import {state,lighting,lit} from './arena.mjs'
import {playtest} from './drill.mjs'
import {contact} from './contact.mjs'
const round=x=>Math.round(x*100)/100
const norm=x=>Math.atan2(Math.sin(x),Math.cos(x))
const save=(dir,name,x)=>fs.writeFileSync(join(dir,name+'.json'),JSON.stringify(x))
const sum=a=>a.reduce((x,y)=>x+y,0)
export function rates(frames){
 const deltas=frames.slice(1).map((v,i)=>v[0]-frames[i][0]).sort((a,b)=>a-b)
 const max=i=>Math.max(0,...frames.map(f=>f[i]))
 return {frames:frames.length,avg:round(1000*deltas.length/sum(deltas)),p95:round(deltas[Math.ceil(deltas.length*.95)-1]),worst:round(deltas.at(-1)),stalls:deltas.filter(v=>v>50).length,draws:max(5),geometries:max(6),triangles:max(7)}
}
export async function session(open,root,signal,fn){
 const w=await open(root,1920,1080,{measure:true})
 const {p,wait}=w
 const stop=()=>{void w.close().catch(()=>{})}
 signal?.addEventListener('abort',stop,{once:true})
 try{
  signal?.throwIfAborted()
  await wait(580);await p.locator('#start').click({timeout:2500});await wait(500)
  let x=960,y=540,sx=.002,sy=.002
  await p.mouse.move(x,y);await wait(90)
  await p.evaluate(async()=>{
   const {G}=await import('./entry.js'),T=await import('./lib/three.module.js')
   const frameLog=[]
   const attached=o=>{for(;o;o=o.parent)if(o===G.scene)return true;return false}
   const cores=()=>{
    const can=G.cores||G.targets
    const list=Array.isArray(can)?can.map(o=>o.mesh||o):G.scene.children.filter(o=>o.userData?.isTarget||o.geometry?.type==='CylinderGeometry'&&o.material?.emissive?.getHex()&&Math.abs(o.position.y)<2)
    return list.filter(o=>o?.position&&o.visible&&attached(o))
   }
   let prev=-1
   const tick=t=>{
    const i=G.renderer.info
    if(prev!==i.render.frame&&frameLog.length<12000){
     const live=G.enemies?.filter(e=>e.alive!==false&&e.hp>0)
     frameLog.push([t,G.wave,G.score,live?.length,G.player.energy,i.render.calls,i.memory.geometries,i.render.triangles,cores().length,!!G.active,live?.map(e=>[e.mesh.id,e.pts??e.points??null])])
     prev=i.render.frame
    }
    requestAnimationFrame(tick)
   }
   requestAnimationFrame(tick)
   window.readPerf=()=>frameLog
   window.readTargets=()=>{
    const c=G.camera
    const mats=new Set(),textures=new Set(),parts=[]
    G.scene.traverseVisible(o=>{
     if(!o.isMesh)return
     for(const m of [].concat(o.material||[])){
      mats.add(m.uuid)
      for(const k of ['map','roughnessMap','normalMap','aoMap','metalnessMap'])if(m[k])textures.add(m[k].uuid)
     }
     if(c.getObjectById(o.id)||G.weapon?.getObjectById?.(o.id)){
      const v=o.getWorldPosition(new T.Vector3()).project(c)
      if([v.x,v.y,v.z].every(d=>Math.abs(d)<1))parts.push(o.id)
     }
    })
    const target=o=>({id:o.id,d:o.position.distanceTo(c.position),pos:o.getWorldPosition(new T.Vector3()).toArray()})
    return {cores:cores().map(target).sort((a,b)=>a.d-b.d),materials:mats.size,textures:textures.size,weaponParts:parts.length,cameraAttached:attached(c)}
   }
  })
  const see=()=>state(p),objects=()=>p.evaluate(()=>readTargets())
  const aim=async target=>{
   for(let i=0;i<5;i++){
    const s=await see(),pos=typeof target==='function'?target(s):target
    if(!pos||!s.active)return false
    const [a,b,c]=pos.map((v,k)=>v-s.cam[k])
    const yaw=norm(s.yaw-Math.atan2(-a,-c)),pitch=s.pitch-Math.atan2(b,Math.hypot(a,c))
    if(Math.abs(yaw)<.005&&Math.abs(pitch)<.006)return true
    const dx=Math.round(yaw/sx),dy=Math.round(pitch/sy)
    await p.mouse.move(x+=dx,y+=dy,{steps:2});await wait(42)
    const v=await see(),rx=norm(s.yaw-v.yaw)/dx,ry=(s.pitch-v.pitch)/dy
    if(Math.abs(dx)>7&&rx>.0001&&rx<.01)sx=rx
    if(Math.abs(dy)>7&&ry>.0001&&ry<.01)sy=ry
   }
   return false
  }
  const fire=async n=>{await p.mouse.down();await wait(n);await p.mouse.up()}
  const result=await fn({...w,aim,fire,see,objects,frames:()=>p.evaluate(()=>readPerf())})
  result.faults=w.faults.slice(0,3)
  return result
 }finally{signal?.removeEventListener('abort',stop);await w.close()}
}
export async function stress(open,root,dir,signal){
 fs.mkdirSync(dir,{recursive:true})
 return session(open,root,signal,async({see,aim,fire,objects,p,wait,frames,snap})=>{
  const s=await see(),result={...await objects(),locked:s.locked,fov:s.fov,energy:s.energy,score:s.score}
  await p.mouse.down({button:'right'});await wait(350)
  result.zoom=(await see()).fov
  const core=result.cores[0]
  if(core){
   await aim(core.pos)
   const before=await see()
   result.before=[before.score,before.energy,before.actors.length]
   const offset=(await frames()).length
   for(let i=0;i<8;i++){
    await fire(105);await wait(70)
    if(!(await objects()).cores.some(c=>c.id===core.id))break
   }
   const destroyed=await see()
   result.destroyed=!(await objects()).cores.some(c=>c.id===core.id)
   result.hit=[destroyed.score,destroyed.energy,destroyed.actors.length]
   const n=(await frames()).length
   if(result.destroyed){
    await aim(core.pos)
    await fire(600)
   }
   const again=await see()
   result.repeat=[again.score,again.energy,again.actors.length]
   result.ghost=result.destroyed&&destroyed.score<again.score&&destroyed.actors.length===again.actors.length&&(await objects()).cores.length===result.cores.length-1
   result.free=destroyed.energy>=before.energy&&result.destroyed
   await wait(400)
   const f=(await frames()).slice(offset)
   result.perf=rates(f);result.repeatFrame=n-offset;save(dir,'stress',f)
   await snap(join(dir,'burst.jpg'))
  }
  return result
 })
}
export function ledger(frames){
 const waves=[],errors=new Set()
 let prev=null,total=0
 for(const f of frames){
  const [,wave,score,count,energy,,,,cores,active]=f
  if(!Number.isFinite(score)||!Number.isFinite(energy)||energy<0||!Number.isInteger(count))errors.add('invalid resource')
  const loss=prev?.[10]?.filter(([id])=>!f[10]?.some(x=>x[0]===id))
  if(loss?.length&&loss.every(x=>Number.isFinite(x[1]))&&cores===prev[8]&&score-prev[2]!==sum(loss.map(x=>x[1])))errors.add('reward mismatch')
  if(!prev||wave!==prev[1]){
   if(prev&&(wave!==prev[1]+1||prev[3]>1))errors.add('out of order wave')
   if(prev)total+=loss?.length??prev[3]
   if(count)waves.push({wave,count,score})
  }else{
   if(count>prev[3])errors.add('extra spawn')
   if(score>prev[2]&&count===prev[3]&&cores>=prev[8])errors.add('score without removal')
   if(score<prev[2])errors.add('score decreased')
   if(count<prev[3]&&score<=prev[2])errors.add('unrewarded kill')
   total+=Math.max(0,prev[3]-count)
  }
  prev=f
 }
 return {waves,total,errors:[...errors]}
}
export async function campaign(open,root,dir,signal,timeout=78000){
 fs.mkdirSync(dir,{recursive:true})
 return session(open,root,signal,async({p,see,aim,fire,wait,frames,snap,objects})=>{
  const start=Date.now(),initial=await see(),r={initial:initial.wave,score:initial.score,lock:initial.locked,attempts:0,initialCores:(await objects()).cores.length}
  const events=[]
  let previous='',stuck=0,move=0
  await p.mouse.down({button:'right'})
  while(Date.now()-start<timeout){
   const s=await see()
   events.push([s.time,s.wave,s.actors.length,s.score,s.hp,s.energy,s.actors[0]?.hp])
   if(!s.active||s.wave>initial.wave+4||s.actors.length>35)break
   if(!s.actors.length){await wait(135);continue}
   if(s.energy<16)await p.keyboard.press('r')
   const key=[s.wave,s.actors.length,s.actors[0].hp].join('/')
   if(previous===key)stuck++;else stuck=0
   if(stuck>=4){
    const k=['d','w','a','s'][move++%4]
    await p.keyboard.down(k);await wait(640);await p.keyboard.up(k);stuck=0
    if(move>6)break
   }
   previous=key
   const id=s.actors[0].id
   await aim(v=>v.actors.find(a=>a.id===id)?.pos)
   await fire(180)
   r.attempts++
  }
  const end=await see(),data=await frames()
  Object.assign(r,ledger(data),{perf:rates(data),end:end.wave,remaining:end.actors.length,active:end.active,score:end.score,hp:end.hp,elapsed:Date.now()-start,text:(await p.locator('body').innerText()).slice(0,160)})
  r.win=r.lock&&!end.active&&end.hp>0&&r.waves.length===5&&r.remaining===0&&r.score>initial.score&&!/失败|阵亡|战败|defeat/i.test(r.text)
  r.last=events.slice(-4)
  save(dir,'frames',data);save(dir,'path',events)
  await snap(join(dir,'end.jpg'))
  if(r.win&&await p.locator('#start').isVisible()){
   await p.locator('#start').click({timeout:1600});await wait(400)
   const n=await see()
   r.reset={wave:n.wave,score:n.score,enemies:n.actors.length,hp:n.hp,energy:n.energy,active:n.active,cores:(await objects()).cores.length}
   if(r.reset.cores!==r.initialCores)r.errors.push('device reset')
   if(!n.active||n.wave!==initial.wave||n.score!==initial.score||n.actors.length!==initial.actors.length||n.hp!==initial.hp||n.energy!==initial.energy)r.errors.push('restart state')
  }else if(r.win)r.errors.push('restart unavailable')
  return r
 })
}

// Contact sheet is made separately: JPEG readback must not contaminate timings.
export async function gallery(open,root,dir,signal){
 fs.mkdirSync(dir,{recursive:true})
 return session(open,root,signal,async({see,aim,fire,objects,p,wait,snap})=>{
  const image=async name=>(await snap(join(dir,name+'.jpg'))).toString('base64')
  const views=[await image('spawn')]
  const target=(await objects()).cores[0]
  const o=target||((await see()).actors[0])
  if(o){
   await aim(o.pos)
   views.push(await image('sight'))
   await p.mouse.down()
   try{
    for(let i=0;i<24;i++){
     await wait(50)
     if(target?!(await objects()).cores.some(a=>a.id===o.id):!(await see()).actors.some(a=>a.id===o.id))break
    }
   }finally{await p.mouse.up()}
   views.push(await image('flash'));await wait(640);views.push(await image('smoke'))
  }
  const data=await p.evaluate(async imgs=>{
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
   const ims=await Promise.all(imgs.map(async src=>{const im=new Image();im.src='data:image/jpeg;base64,'+src;await im.decode();return im}))
   for(const w of [512,432,352,288,224]){
    const h=w*9/16
    canvas.width=w*2;canvas.height=h*2
    ims.forEach((im,i)=>ctx.drawImage(im,i%2*w,Math.floor(i/2)*h,w,h))
    const raw=canvas.toDataURL('image/jpeg',.73).split(',')[1]
    if(raw.length<85000)return raw
   }
  },views)
  if(data)fs.writeFileSync(join(dir,'sheet.jpg'),Buffer.from(data,'base64'))
  return {data}
 })
}
export async function drive(open,root,dir,signal){
 const r=await playtest(open,root,dir,'motion',signal)
 if(!r.collision?.ok&&r.collision?.wall&&!r.collision.crossed){
  const normal=await contact(open,root,join(dir,'normal'),r.collision,signal)
  r.collision.face=normal.verdict
  if(normal.verdict==='blocked')r.issues=r.issues.filter(k=>k!=='collision')
 }
 return r
}
export function issues(test,r){
 const errors=[]
 if(!r||r.faults?.length||r.error)errors.push('runtime')
 if(!r)return errors
 if(test==='drive')return [...new Set([...errors,...(r.issues||[])])]
 if(test==='combat'){
  if(!r.win)errors.push('campaign')
  if(r.errors?.length)errors.push('rules')
 }
 if(test==='stress'){
  if(!r.weaponParts)errors.push('weapon')
  if(!(r.zoom<r.fov-2))errors.push('zoom')
  if(!r.destroyed)errors.push('device')
  if(r.ghost||r.free)errors.push('rules')
 }
 if(r.perf){
  const p=r.perf
  if(p.draws>480||p.worst>180||p.p95>28||p.avg<50)errors.push('performance')
 }
 return errors
}
