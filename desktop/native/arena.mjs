// Play a Three.js build from the outside. Read the exported runtime to measure
// geometry and state. Only browser input, no changes to game state or clocks.
import fs from 'node:fs'
import {join} from 'node:path'
const round=x=>Math.round(x*1000)/1000
const norm=x=>Math.atan2(Math.sin(x),Math.cos(x))
export async function state(page){
 return page.evaluate(async()=>{
  const {G}=await import('./entry.js')
  const T=await import('./lib/three.module.js')
  const c=G.camera,player=G.player,e=new T.Euler().setFromQuaternion(c.quaternion,'YXZ')
  const stat=o=>o&&Number.isFinite(o.hp??o.health??o.life)&&(o.hp??o.health??o.life)>0
  const actors=new Map()
  function add(o,data){
   if(o?.position&&o.parent&&!data?.isTarget&&!o.userData?.isTarget&&o!==c&&o!==G.scene&&o!==G.weapon){
    const center=new T.Box3().setFromObject(o).getCenter(new T.Vector3())
    const v=center.clone().sub(c.position)
    if(v.length()<.4)return
    actors.set(o.id,{id:o.id,distance:v.length(),pos:center.toArray(),hp:data.hp??data.health??data.life})
   }
  }
  for(const v of [G.enemies,G.bots,G.foes,G.hostiles])if(Array.isArray(v))
   for(const o of v)if(actors.size<40&&stat(o))add(o.mesh||o.group||o.grp||o.root||o,o)
  for(const o of G.scene.children){
   if(actors.size>=40)break
   if(stat(o.userData)||/enemy|drone|bot/i.test(o.name))add(o,o.userData)
  }
  const targets=G.scene.children.filter(o=>o.userData?.isTarget).map(o=>o.position.toArray())
  return {time:Math.round(performance.now()),active:!!G.active,locked:!!document.pointerLockElement,pos:player.pos.toArray(),cam:c.position.toArray(),yaw:e.y,pitch:e.x,fov:c.fov,score:G.score,wave:G.wave??G.hud?.wave,hp:player.health,energy:player.energy,actors:[...actors.values()].sort((a,b)=>a.distance-b.distance),targets,draws:window.__observed?.drawFrames,frame:G.renderer.info.render.frame}
 })
}
export async function lighting(page,raw){
 return page.evaluate(async data=>{
  const image=new Image();image.src='data:image/jpeg;base64,'+data;await image.decode()
  const canv=document.createElement('canvas'),ctx=canv.getContext('2d')
  canv.width=320;canv.height=180;ctx.drawImage(image,0,0,320,180)
  const pix=ctx.getImageData(0,0,320,180).data
  let count=0,sum=0,dark=0,white=0,colors=0
  const hist=new Array(256).fill(0),cells=Array.from({length:24},()=>[0,0])
  for(let y=9;y<171;y++)for(let x=8;x<312;x++){
   const n=4*(y*320+x),v=pix[n]*.2126+pix[n+1]*.7152+pix[n+2]*.0722
   count++;sum+=v;dark+=+(v<16);white+=+(v>240);colors+=+(Math.max(pix[n],pix[n+1],pix[n+2])-Math.min(pix[n],pix[n+1],pix[n+2])>24)
   hist[Math.round(v)]++
   const cell=cells[Math.floor(y/45)*6+Math.floor(x*6/320)]
   cell[0]+=v;cell[1]++
  }
  const percentile=p=>{let v=0;return hist.findIndex(n=>(v+=n)>=p*count)}
  const r=v=>Math.round(v*1000)/1000
  return {mean:r(sum/count),dark:r(dark/count),clipped:r(white/count),chroma:r(colors/count),p10:percentile(.1),p50:percentile(.5),p90:percentile(.9),readableCells:cells.filter(([s,n])=>s/n>=20).length}
 },raw.toString('base64'))
}
export function lit(s){
 return s.mean>=30&&s.dark<=.55&&s.clipped<=.22&&s.p90-s.p10>=28&&s.readableCells>=12
}
function rig(w){
 const {p,wait}=w
 let x=640,y=360,scaleX=.002,scaleY=.002
 const aim=async (target,focus=false)=>{
  for(let n=0;n<4;n++){
   const s=await state(p)
   const dest=typeof target==='function'?target(s):target
   if(!dest||!s.active)return false
   const [dx,dy,dz]=dest.map((q,i)=>q-s.cam[i])
   const horizontal=norm(s.yaw-Math.atan2(-dx,-dz)),vertical=s.pitch-Math.atan2(dy,Math.hypot(dx,dz))
   if(Math.abs(horizontal)<.008&&Math.abs(vertical)<.01)return true
   const mx=Math.round(horizontal/scaleX),my=Math.round(vertical/scaleY)
   await p.mouse.move(x+=mx,y+=my,{steps:2});await wait(focus?43:65)
   const next=await state(p)
   const nx=norm(s.yaw-next.yaw)/mx,ny=(s.pitch-next.pitch)/my
   if(Math.abs(mx)>=8&&nx>.0001&&nx<.015)scaleX=nx
   if(Math.abs(my)>=8&&ny>.0001&&ny<.015)scaleY=ny
  }
  return false
 }
 const begin=async()=>{
  await wait(380)
  await p.locator('#start').click({timeout:2300})
  await wait(520)
  await p.mouse.move(x,y)
  await wait(80)
  const s=await state(p)
  if(!s.active)throw Error('start did not activate gameplay')
  return s
 }
 return {begin,aim}
}
async function inspect(w,dir,r){
 const {p,wait,snap}=w,{begin,aim}=rig(w)
 const base=await begin()
 r.lock=base.locked
 r.visual=[]
 const shot=async name=>r.visual.push(await lighting(p,await snap(join(dir,name+'.jpg'))))
 await shot('spawn')
 const axes={w:[-Math.sin(base.yaw),-Math.cos(base.yaw)],d:[Math.cos(base.yaw),-Math.sin(base.yaw)]}
 r.direction={}
 for(const key of ['d','a','w','s']){
  const before=await state(p)
  await p.keyboard.down(key);await wait(340);await p.keyboard.up(key);await wait(260)
  const after=await state(p),v=axes[key==='w'||key==='s'?'w':'d']
  const delta=(after.pos[0]-before.pos[0])*v[0]+(after.pos[2]-before.pos[2])*v[1]
  r.direction[key]=round(delta*('as'.includes(key)?-1:1))
 }
 const cur=await state(p)
 const boxes=await p.evaluate(async()=>{
  const {G}=await import('./entry.js')
  return (G.colliders||[]).map(b=>b.box||b).filter(b=>b.min&&b.max).map(b=>[b.min.toArray(),b.max.toArray()])
 })
 const walls=boxes.map(([lo,hi])=>{
  const near=lo.map((n,i)=>Math.max(n,Math.min(hi[i],cur.pos[i]))),dx=near[0]-cur.pos[0],dz=near[2]-cur.pos[2]
  return {lo,hi,near,distance:Math.hypot(dx,dz)}
 }).filter(b=>b.distance>1&&b.distance<30&&b.hi[1]>1&&b.lo[1]<1.6&&Math.min(b.hi[0]-b.lo[0],b.hi[2]-b.lo[2])>.6).sort((a,b)=>a.distance-b.distance)
 const wall=walls[0]
 if(!wall){r.collision={ok:false,reason:'no reachable upright collider found'};return}
 const target=wall.hi.map((q,i)=>i===1?cur.cam[i]:wall.near[i]===cur.pos[i]?cur.pos[i]:(q+wall.lo[i])/2)
 const aligned=await aim(target)
 await shot('approach')
 const dist=pos=>Math.hypot(...[0,2].map(i=>Math.max(wall.lo[i]-pos[i],pos[i]-wall.hi[i],0)))
 const inside=pos=>[0,2].every(i=>pos[i]>wall.lo[i]+.015&&pos[i]<wall.hi[i]-.015)
 const path=[],start=Date.now()
 await p.keyboard.down('Shift');await p.keyboard.down('w')
 let crossed=false,min=Infinity
 try{
  while(Date.now()-start<Math.min(6200,1300+wall.distance*240)){
   await wait(70)
   const s=await state(p)
   min=Math.min(min,dist(s.pos));path.push(s.pos.map(round))
   if(!s.active||inside(s.pos)){crossed=inside(s.pos);break}
   if(path.length>6&&dist(s.pos)<.8&&Math.hypot(...path.at(-1).map((x,i)=>x-path.at(-5)[i]))<.08)break
  }
 }finally{await p.keyboard.up('w');await p.keyboard.up('Shift')}
 const ok=aligned&&!crossed&&min<.8&&path.length>4&&path.slice(-4).every(v=>dist(v)<.8)&&Math.abs(dist(path.at(-1))-dist(path.at(-4)))<.12
 r.collision={ok,aligned,crossed,wall,nearest:round(min),last:path.slice(-3)}
 fs.writeFileSync(join(dir,'path.json'),JSON.stringify(path))
 await snap(join(dir,'contact.jpg'))
}
async function battle(w,dir,r){
 const {p,wait,snap}=w,{begin,aim}=rig(w)
 const initial=await begin()
 const steps=[]
 r.wave={ok:false,start:initial.wave,count:initial.actors.length,score:initial.score,locked:initial.locked,shots:0}
 const result=r.wave
 if(!initial.actors.length||!Number.isFinite(initial.wave)){result.reason='wave or live opponent state unavailable';return}
 const start=Date.now()
 await p.mouse.down({button:'right'})
 let zero=0,newWave=0,stopped=false,t=0
 try{
  while(Date.now()-start<24000){
   const s=await state(p)
   steps.push([s.time,s.wave,s.actors.length,s.score,s.hp,s.energy])
   result.end=s.wave;result.remaining=s.actors.length;result.finalScore=s.score
   if(!s.active){result.reason='game stopped before stable next wave';break}
   if(s.wave>initial.wave+1||s.actors.length>initial.actors.length*3+4){
    result.reason='duplicate transition or population spike after first wave';break
   }
   if(s.wave===initial.wave+1&&s.actors.length){
    if(!newWave)newWave=s.time
    if(s.time-newWave>=2250){
     result.ok=initial.wave===1&&s.score>initial.score&&result.shots>0&&initial.locked
     result.stableMs=s.time-newWave;break
    }
    await wait(70);continue
   }
   if(!s.actors.length){
    if(!zero){zero=s.time;await snap(join(dir,'cleared.jpg'))}
    if(s.time-zero>6500){result.reason='no next wave after clearance';break}
    await wait(90);continue
   }
   if(s.energy<14)await p.keyboard.press('r')
   const id=s.actors[0].id
   await aim(v=>v.actors.find(a=>a.id===id)?.pos,true)
   await p.mouse.down();await wait(165);await p.mouse.up()
   result.shots++
   if(!t&&s.score>initial.score){t=s.time;await snap(join(dir,'hit.jpg'))}
  }
  if(!result.ok&&!result.reason)result.reason='incomplete first wave or no score gain'
  result.emptyAt=zero||null
  if(result.ok||result.remaining<=10)await snap(join(dir,'next.jpg'))
 }finally{
  fs.writeFileSync(join(dir,'battle.json'),JSON.stringify(steps))
  if(result.remaining>10)stopped=true
  if(!stopped)await p.mouse.up({button:'right'})
 }
}
export async function playtest(open,root,dir,mode='all',signal=null){
 fs.mkdirSync(dir,{recursive:true})
 const r={mode,faults:[],issues:[]}
 const session=async fn=>{
  signal?.throwIfAborted()
  const w=await open(root,1280,720)
  const cancel=()=>{void w.close().catch(()=>{})}
  signal?.addEventListener('abort',cancel,{once:true})
  try{await fn(w,dir,r)}catch(e){r.faults.push(e.message.slice(0,280))}
  finally{signal?.removeEventListener('abort',cancel);r.faults.push(...w.faults.slice(0,2));await w.close()}
 }
 if(mode!=='wave'){
  await session(inspect)
  if(r.visual?.length!==2||!r.visual.every(lit))r.issues.push('lighting')
  if(!r.direction||Object.values(r.direction).length!==4||Object.values(r.direction).some(x=>!(x>.25)))r.issues.push('direction')
  if(!r.collision?.ok)r.issues.push('collision')
 }
 if(mode==='wave'||mode==='all'){
  await session(battle)
  if(!r.wave?.ok)r.issues.push('wave')
 }
 if(r.faults.length)r.issues.push('runtime')
 r.ok=!r.issues.length
 fs.writeFileSync(join(dir,'report.json'),JSON.stringify(r,null,2))
 return r
}
