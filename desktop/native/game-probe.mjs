import fs from 'node:fs'
import {join} from 'node:path'
// Read-only observations. Inspect live camera, UI and sound activity across real inputs.
export async function observe(w,dir){
 fs.mkdirSync(dir,{recursive:true})
 const {p,wait,start,sample,faults}=w
 const r={ok:false,faults}
 try{
  await wait(650)
  const button=p.locator('button:visible').filter({hasText:/开\s*始|部\s*署|进\s*入|启\s*动|出击|play|deploy|start|engage|launch/i}).first()
  if(await button.isVisible())await button.click({timeout:2000})
  else await start()
  await wait(800)
  const snap=async()=>{
   const {drawFrames,locked,sources,text}=await sample()
   const status=await p.evaluate(async()=>{
    const {G}=await import('./entry.js')
    const points={},state={},seen=new Set()
    function visit(o,key,depth){
     if(!o||typeof o!=='object'||seen.has(o)||depth>2||Array.isArray(o)||ArrayBuffer.isView(o)||o instanceof Node)return
     seen.add(o)
     if(o.isPerspectiveCamera||o.position?.isVector3&&/player|cam|rig/i.test(key)){
      points[key]=[o.position.x,o.position.z]
     }
     if(o.isObject3D||o.isWebGLRenderer)return
     for(const k of Object.keys(o).slice(0,160)){
      const v=o[k]
      if(typeof v==='number'&&/ammo|shot|bullet|fire|mag|energy|recoil|kick|charge|round/i.test(k))state[key+'.'+k]=v
      if(typeof v==='object')visit(v,key+'.'+k,depth+1)
     }
    }
    visit(G,'G',0)
    return {points,state}
   })
   return {drawFrames,locked,sources,text:text.slice(0,200),...status}
  }
  r.before=await snap()
  await p.keyboard.down('w');await wait(450);await p.keyboard.up('w')
  r.moved=await snap()
  await p.mouse.down();await wait(170);r.fired=await snap();await p.mouse.up()
  const delta=Object.entries(r.moved.points).map(([k,[x,z]])=>r.before.points[k]?Math.hypot(x-r.before.points[k][0],z-r.before.points[k][1]):0)
  r.displacement=delta.length?Math.max(...delta):null
  r.shotSignal=JSON.stringify(r.moved.state)!==JSON.stringify(r.fired.state)||r.fired.sources>r.moved.sources||r.moved.text!==r.fired.text
  r.ok=!faults.length&&r.fired.drawFrames-r.before.drawFrames>=3&&r.displacement>.035&&r.shotSignal
  if(!r.ok)r.reason='Expected observable horizontal displacement following W and a response to primary fire, continuous draws and no exceptions. Verify start button and active input.'
 }catch(e){r.error=e.message.slice(0,400)}
 finally{await w.close()}
 fs.writeFileSync(join(dir,'play.json'),JSON.stringify(r,null,2))
 return r
}
