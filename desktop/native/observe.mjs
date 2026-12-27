// HO2 Forge observer. Runs a build in a real offline browser and reports facts that
// generated code tends to hide: swallowed exceptions, functions that never ran,
// objects that never reach the screen, and scripted checks of actual behaviour.
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
const origin='http://127.0.0.1:41593/'
const exe=['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Google/Chrome/Application/chrome.exe'].find(existsSync)
const mime={html:'text/html; charset=utf-8',js:'text/javascript',css:'text/css',json:'application/json'}
const csp="default-src 'self' data: blob:; connect-src 'self' data: blob:; object-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:; style-src 'self' 'unsafe-inline'; frame-src 'none'; form-action 'none'"

export async function session(root,signal,fn,{width=1600,height=900,deep=false}={}){
 if(!exe)throw Error('未找到 Edge 或 Chrome')
 signal?.throwIfAborted()
 const {chromium}=await import('../bin/playwright-core/index.mjs')
 const b=await chromium.launch({headless:true,executablePath:exe,chromiumSandbox:true,args:['--disable-background-networking','--disable-extensions','--disable-sync','--no-first-run','--mute-audio','--autoplay-policy=no-user-gesture-required','--use-angle=d3d11','--enable-gpu']})
 const stop=()=>void b.close().catch(()=>{})
 signal?.addEventListener('abort',stop,{once:true})
 try{
  const ctx=await b.newContext({viewport:{width,height},serviceWorkers:'block',acceptDownloads:false,locale:'zh-CN'})
  const errors=new Map(),warnings=new Set()
  const add=(kind,text,at='')=>{
   const key=kind+text.slice(0,160)+at,e=errors.get(key)
   if(e)e.count++
   else if(errors.size<40)errors.set(key,{kind,text:text.slice(0,900),at,count:1})
  }
  await ctx.route('**/*',r=>{
   const u=r.request().url(),name=u.startsWith(origin)?decodeURIComponent(new URL(u).pathname.slice(1))||'index.html':''
   if(name==='favicon.ico')return r.fulfill({status:204})
   if(!/^(?:lib\/)?[\w.-]+\.(?:js|html|css|json)$/.test(name)||!existsSync(join(root,name))){add('resource','缺少文件或试图联网 '+u.slice(0,150));return r.abort()}
   return r.fulfill({body:readFileSync(join(root,name)),contentType:mime[name.split('.').at(-1)],headers:{'Content-Security-Policy':csp}})
  })
  const p=await ctx.newPage()
  p.setDefaultTimeout(4000)
  p.on('dialog',d=>void d.dismiss().catch(()=>{}))
  p.on('pageerror',e=>add('uncaught',String(e.stack||e.message).replaceAll(origin,'')))
  p.on('console',m=>{
   const t=m.text().replaceAll(origin,'')
   if(m.type()==='error')add('console',t)
   else if(m.type()==='warning'&&warnings.size<8)warnings.add(t.slice(0,300))
  })
  await p.addInitScript(()=>{
   const s=window.__ho2={frames:0,draws:0,drawn:0,sounds:0,gaps:[],trace:null}
   const at=()=>new Error().stack.split('\n').slice(4).filter(x=>!/\/lib\//.test(x)).slice(0,3).map(x=>x.trim().replace(/^at /,'').replace(location.origin+'/','')).join(' < ')
   const mark=(what,own)=>{if(s.trace&&s.trace.length<40)s.trace.push(Math.round(performance.now()-s.zero)+'ms '+what+(own?' '+at():''))}
   for(const [o,k] of [[Document.prototype,'exitPointerLock'],[Element.prototype,'requestPointerLock']]){const f=o[k];o[k]=function(...a){mark(k,true);return f.apply(this,a)}}
   for(const k of ['blur','focus'])window.addEventListener(k,e=>{if(e.target===window)mark('window '+k)},true)
   document.addEventListener('pointerlockchange',()=>mark('pointerlockchange locked='+!!document.pointerLockElement),true)
   document.addEventListener('click',e=>mark('click '+(e.target.innerText||e.target.tagName||'').slice(0,20)),true)
   for(const k of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){
    const f=WebGL2RenderingContext.prototype[k];WebGL2RenderingContext.prototype[k]=function(...a){s.draws++;return f.apply(this,a)}
   }
   for(const C of [OscillatorNode,AudioBufferSourceNode]){const f=C.prototype.start;C.prototype.start=function(...a){s.sounds++;return f.apply(this,a)}}
   let last=0,old=0
   const tick=t=>{s.frames++;if(s.draws!==old)s.drawn++;old=s.draws;if(last){s.gaps.push(t-last);if(s.gaps.length>600)s.gaps.shift()}last=t;requestAnimationFrame(tick)}
   requestAnimationFrame(tick)
  })
  let cdp
  if(deep){
   cdp=await ctx.newCDPSession(p)
   let pauses=0
   cdp.on('Debugger.paused',e=>{
    const own=e.callFrames.find(f=>f.url.startsWith(origin)&&!f.url.includes('/lib/'))
    if(own&&e.reason!=='other')add(e.data?.uncaught?'uncaught':'swallowed',String(e.data?.description||e.data?.value||e.reason).replaceAll(origin,'').slice(0,500),own.url.slice(origin.length)+':'+(own.location.lineNumber+1)+' '+own.functionName)
    if(++pauses===400)void cdp.send('Debugger.setPauseOnExceptions',{state:'none'}).catch(()=>{})
    void cdp.send('Debugger.resume').catch(()=>{})
   })
   await cdp.send('Debugger.enable');await cdp.send('Debugger.setPauseOnExceptions',{state:'all'})
   await cdp.send('Profiler.enable');await cdp.send('Profiler.startPreciseCoverage',{callCount:true,detailed:false})
  }
  const wait=n=>p.waitForTimeout(n)
  const shot=async file=>{const d=await p.screenshot({type:'jpeg',quality:88});if(file)writeFileSync(file,d);return d}
  const load=async()=>{
   await p.goto(origin+'index.html',{waitUntil:'domcontentloaded',timeout:20000})
   // Wait for something that looks interactive instead of a fixed delay.
   for(let i=0;i<28;i++){
    await wait(500)
    const r=await p.evaluate(()=>({drawn:window.__ho2.drawn,canvas:!!document.querySelector('canvas'),button:[...document.querySelectorAll('button,[role=button]')].some(e=>e.getClientRects().length&&!e.disabled&&getComputedStyle(e).pointerEvents!=='none')})).catch(()=>null)
    if(r&&i>2&&r.button&&(r.drawn>20||!r.canvas))break
   }
  }
  let clicks=0,stuck=false
  const begin=async()=>{
   const words=/开始|进入|启动|部署|出击|继续|play|start|deploy|enter|begin|launch/i
   const l=p.locator('button:visible,[role=button]:visible,#start:visible').filter({hasText:words})
   if(await l.count()){
    const label=(await l.first().innerText()).slice(0,40)
    // A start button that is shown before the program can react loses the first click.
    let tries=0
    const labels=[]
    await p.evaluate(()=>{const s=window.__ho2;s.trace=[];s.zero=performance.now()})
    while(tries<5&&await l.count()){labels.push(await l.first().innerText({timeout:1500}).catch(()=>'?'));await l.first().click({timeout:2500}).catch(e=>{if(!tries)throw e});tries++;await wait(1500)}
    clicks=tries;stuck=await l.count()>0?await l.first().evaluate(e=>e.outerHTML.slice(0,200)+'，位于 #'+(e.parentElement?.closest('[id]')?.id||'')).catch(()=>'?')+'。依次点击的按钮 '+labels.join(' → ')+'。时间线 '+(await p.evaluate(()=>window.__ho2.trace.join('；')).catch(()=>'')).slice(0,1800):''
    if(stuck){await p.keyboard.press('Enter');await wait(700);if(await l.count())await p.mouse.click(width/2,height*.82)}
    return label
   }
   await p.mouse.click(width/2,height/2);await p.keyboard.press('Enter');return ''
  }
  const facts=()=>p.evaluate(()=>{const {gaps,...s}=window.__ho2,g=gaps.slice(-240).sort((a,b)=>a-b);return {...s,p50:g[g.length>>1]||0,p95:g[Math.floor(g.length*.95)]||0,locked:!!document.pointerLockElement,text:document.body.innerText.trim().replace(/\s+/g,' ').slice(0,500)}})
  const coverage=async()=>{
   const {result}=await cdp.send('Profiler.takePreciseCoverage'),out={}
   for(const s of result){
    if(!s.url.startsWith(origin)||s.url.includes('/lib/')||!s.url.endsWith('.js'))continue
    const name=s.url.slice(origin.length),size=s.functions[0]?.ranges[0].endOffset||1,idle=[]
    for(const f of s.functions){const r=f.ranges[0];if(!r.count&&!idle.some(x=>r.startOffset>=x[1]&&r.endOffset<=x[2]))idle.push([f.functionName||'(匿名)',r.startOffset,r.endOffset])}
    out[name]={ran:+(1-idle.reduce((n,x)=>n+x[2]-x[1],0)/size).toFixed(2),idle:idle.filter(x=>x[2]-x[1]>350).sort((a,b)=>b[2]-b[1]-a[2]+a[1]).slice(0,7).map(x=>x[0])}
   }
   return out
  }
  return await fn({p,wait,shot,load,begin,facts,coverage,errors:()=>[...errors.values()],clicks:()=>clicks,stuck:()=>stuck,warnings,width,height})
 }finally{signal?.removeEventListener('abort',stop);await b.close().catch(()=>{})}
}

// Hide each top-level object once and measure the pixel change. An object that costs
// nothing to hide is not on screen, whatever the source code claims.
const contribution=p=>p.evaluate(async()=>{
 let G,T
 try{if(window.__ho2app)({G,THREE:T}=window.__ho2app);else{({G}=await import('./entry.js'));T=await import('./lib/three.module.js')}}catch{return null}
 if(!G?.renderer||!G.camera||!G.scene)return null
 const c=document.createElement('canvas'),w=c.width=192,h=c.height=108,x=c.getContext('2d',{willReadFrequently:true})
 const draw=()=>{typeof G.render==='function'?G.render():G.renderer.render(G.scene,G.camera);x.drawImage(G.renderer.domElement,0,0,w,h);return x.getImageData(0,0,w,h).data}
 const diff=(a,b)=>{let n=0;for(let i=0;i<a.length;i+=4)n+=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);return n/(w*h*3)}
 const mean=()=>{const n=5,o=new Float32Array(w*h*4);for(let k=0;k<n;k++){const d=draw();for(let i=0;i<o.length;i++)o[i]+=d[i]/n}return o}
 for(let k=0;k<6;k++)draw()
 const base=mean(),noise=Math.max(diff(base,mean()),diff(base,mean()))
 let sum=0,dark=0,burnt=0
 for(let i=0;i<base.length;i+=4){const l=.2126*base[i]+.7152*base[i+1]+.0722*base[i+2];sum+=l;if(l<14)dark++;if(l>246)burnt++}
 const list=[...G.camera.children.map(o=>['相机子物体',o]),...G.scene.children.filter(o=>o!==G.camera).map(o=>['场景',o])]
 const rows=[]
 for(const [where,o] of list.slice(0,60)){
  let meshes=0;o.traverse(m=>{if(m.isMesh||m.isPoints||m.isSprite||m.isLine)meshes++})
  if(!meshes)continue
  const was=o.visible;let change=0
  if(was){o.visible=false;const now=mean();o.visible=true;change=diff(base,now)}
  const box=new T.Box3().setFromObject(o),v=box.getCenter(new T.Vector3()).project(G.camera)
  rows.push({where,name:o.name||o.type,meshes,visible:was,change:+Math.max(0,change-noise).toFixed(3),center:[+v.x.toFixed(2),+v.y.toFixed(2),+v.z.toFixed(3)],...(where==='相机子物体'?{position:o.position.toArray().map(n=>+n.toFixed(3)),scale:o.scale.x}:{})})
 }
 return {mean:+(sum/(w*h)).toFixed(1),dark:+(dark/(w*h)).toFixed(3),burnt:+(burnt/(w*h)).toFixed(3),noise:+noise.toFixed(3),objects:rows}
}).catch(e=>({error:e.message.slice(0,200)}))

const value=(p,js,key='')=>p.evaluate(async ([js,key])=>{
 let G,T
 if(window.__ho2app)({G,THREE:T}=window.__ho2app)
 else{try{({G}=await import('./entry.js'))}catch{};T=await import('./lib/three.module.js').catch(()=>null)}
 window.__save??={}
 const r=await new Function('G','THREE','S','H','return ('+js+'\n)')(G,T,window.__save,window.__ho2)
 // Keep saved objects live-typed (Vector3 methods), but copied so later frames cannot change them.
 if(key){window.__save[key]=r&&typeof r==='object'?(typeof r.clone==='function'?r.clone():structuredClone(r)):r;return null}
 return typeof r==='object'&&r!==null?JSON.stringify(r)?.slice(0,300):r
},[js,key])
export const operations=['click','key','down','up','mouse','fire','aim','wait','save','do','reload']
export function validChecks(list){
 return Array.isArray(list)&&list.length>0&&list.length<=24&&list.every(c=>typeof c?.name==='string'&&typeof c.expect==='string'&&Array.isArray(c.steps)&&c.steps.length<=24&&c.steps.every(s=>Array.isArray(s)&&operations.includes(s[0])))
}
async function act(s,[op,a,b]){
 const {p,wait}=s,ms=n=>Math.max(0,Math.min(4000,Number(n)||0))
 switch(op){
  case 'click':return p.locator(a).filter({visible:true}).first().click()
  case 'key':await p.keyboard.down(a);await wait(ms(b)||80);return p.keyboard.up(a)
  case 'down':case 'up':return p.keyboard[op](a)
  case 'mouse':{const x=s.width/2,y=s.height/2;await p.mouse.move(x,y);await p.mouse.move(x+Number(a||0),y+Number(b||0),{steps:6});return}
  case 'fire':await p.mouse.down();await wait(ms(a)||90);return p.mouse.up()
  case 'aim':await p.mouse.down({button:'right'});await wait(ms(a)||400);return p.mouse.up({button:'right'})
  case 'wait':return wait(ms(a))
  case 'save':return value(p,b,a)
  case 'do':return value(p,'(()=>{'+a+'\n})()')
  case 'reload':await s.load();await s.begin();return wait(1200)
 }
}
export async function observe(root,{dir,tag='run',checks=[],signal,interactive=true,repeat=2}={}){
 mkdirSync(dir,{recursive:true})
 const file=n=>join(dir,tag+'-'+n+'.jpg'),out={tag,shots:{},checks:[]}
 await session(root,signal,async s=>{
  const {p,wait}=s
  try{
   await s.load();await s.shot(out.shots.menu=file('menu'))
   if(interactive){
    out.start=await s.begin();out.clicks=s.clicks();out.stuck=s.stuck();await wait(1200);await s.shot(out.shots.live=file('live'))
    out.screen=await contribution(p)
    for(const k of ['w','a','d'])await act(s,['key',k,350])
    await act(s,['mouse',120,30]);await p.mouse.down();await wait(130);await s.shot(out.shots.fire=file('fire'));await wait(900);await p.mouse.up()
    await act(s,['key','r',90]);await wait(500)
   }
  }catch(e){signal?.throwIfAborted();out.blocked=e.message.replace(/\u001b\[\d+m/g,'').slice(0,500)}
  try{out.coverage=await s.coverage()}catch{}
  out.errors=s.errors();out.warnings=[...s.warnings]
  out.facts=await s.facts().catch(()=>null)
 },{deep:true})
 const play=(first,rows)=>session(root,signal,async s=>{
  const {p,wait}=s
  try{
   await s.load();if(interactive){await s.begin();await wait(1700)}
   if(first){out.speed=await s.facts();await s.shot(out.shots.clean=file('clean'))}
  }catch(e){signal?.throwIfAborted();out.blocked??=e.message.slice(0,500);return}
  for(const c of checks){
   signal?.throwIfAborted()
   const r={name:c.name,ok:false}
   try{
    for(const step of c.steps)await act(s,step)
    r.actual=await value(p,c.expect);r.ok=r.actual===true
    if(!r.ok&&c.show)r.values=await value(p,c.show).catch(e=>e.message.slice(0,120))
   }catch(e){signal?.throwIfAborted();r.error=e.message.replace(/\u001b\[\d+m/g,'').slice(0,300)}
   if(!r.ok&&first)await s.shot(out.shots['fail'+rows.length]=file('fail'+rows.length)).catch(()=>{})
   rows.push(r)
  }
 })
 if(checks.length||interactive)await play(true,out.checks)
 // Games contain chance. One pass or one failure proves little, so count over several rounds.
 if(checks.length&&repeat&&!out.blocked){
  const more=await Promise.all(Array.from({length:repeat},async()=>{const rows=[];await play(false,rows);return rows}))
  out.checks=out.checks.map((c,i)=>{
   const all=[c,...more.map(m=>m[i]).filter(Boolean)],bad=all.filter(x=>!x.ok)
   return {...(bad[0]||c),ok:!bad.length,runs:all.length,fails:bad.length}
  })
 }
 return out
}
// Things the model never gets to redefine.
export function hostIssues(r,interactive=true){
 const n=[],s=r.screen
 if(r.blocked)n.push('页面无法操作：'+r.blocked)
 if(!interactive)return n
 if(r.stuck)n.push('开始按钮无效：玩家点击可见的「'+r.start+'」'+r.clicks+' 次仍停在菜单'+(typeof r.stuck==='string'?'。元素 '+r.stuck+'。如果按钮文字变成了继续，说明已经进入又被立刻暂停，请看时间线里是谁触发的':''))
 else if(r.clicks>1)n.push('开始按钮过早可点：第一次点击没有反应，共点了 '+r.clicks+' 次才进入')
 if((r.speed?.drawn??0)<60)n.push('开始之后画面没有持续渲染，drawn='+r.speed?.drawn)
 if(s?.objects){
  if(!s.objects.some(o=>o.where==='相机子物体'&&o.change>.25))n.push('第一人称装备不在画面上：相机的子物体对像素没有任何贡献 '+JSON.stringify(s.objects.filter(o=>o.where==='相机子物体')))
  if(s.mean<38||s.dark>.35)n.push('画面过暗：平均亮度 '+s.mean+'/255，近黑像素 '+Math.round(s.dark*100)+'%')
  if(s.burnt>.18)n.push('画面过曝：'+Math.round(s.burnt*100)+'% 像素溢出')
 }
 if(r.speed?.p95>34)n.push('帧时间过长：P95 '+r.speed.p95.toFixed(1)+' ms')
 return n
}
