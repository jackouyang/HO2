import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {Readable} from 'node:stream'
import {createHash} from 'node:crypto'
import {tmpdir} from 'node:os'
import {Computer,actionOf} from '../computer.mjs'
import {fit} from '../fit.mjs'
import {candidates,receive,ModelStore} from '../gguf.mjs'

const target={title:'Test',app:'Lab'}
test('point actions require verified full screenshots and bounded integer coordinates',()=>{
 const frame={image:'data:image/jpeg;base64,xx'}
 const plan={kind:'point',x:500,y:30}
 const point=(s,p={})=>actionOf(JSON.stringify({...plan,...p}),s)
 assert.deepEqual(point(frame,{hwnd:124,frame:'fake'}),plan)
 for(const p of [{x:-1},{x:1.1},{y:1000},{y:null}])assert.throws(()=>point(frame,p))
 assert.throws(()=>point({}))
 assert.throws(()=>point({...frame,limited:true}))
})
const snapshot={items:[{id:1,name:'box',role:'Edit',value:'initial',actions:['set']}],stamp:'initial'}
test('only known target actions are accepted, evidence must actually appear',()=>{
 for(const cmd of [{id:2,kind:'set',text:'a'},{id:1,kind:'click'},{id:1,kind:'set',text:'x'.repeat(1001)},{kind:'pwsh',id:1}]){
  assert.throws(()=>actionOf(JSON.stringify(cmd),snapshot))
 }
 assert.deepEqual(actionOf('{"kind":"set","id":1,"text":"a","hwnd":5}',snapshot),{kind:'set',id:1,text:'a'})
 assert.equal(actionOf('{"kind":"done","text":"verified","evidence":"bogus"}',snapshot).evidence,'')
})
for(const scenario of ['approve','reject','abort','password','invalid','unchanged']){
 test('Computer session · '+scenario,async()=>{
  let writes=0,calls=0
  const ctrl=new AbortController(),t={id:'one',question:'set field',count:0}
  const driver=async a=>{
   if(a.op==='act'){assert.equal(a.target,target);writes++;return}
   if(a.op==='list')return [target]
   const change=writes&&scenario!=='unchanged'
   return {...snapshot,sensitive:scenario==='password',stamp:change?'edited':'initial',items:[{...snapshot.items[0],value:change?'new':'initial'}]}
  }
  const c=new Computer({driver,note:()=>{},send:m=>{
   if(!m.step)return
   assert.throws(()=>c.decide({...m,taskId:'other',allow:true}))
   if(scenario==='abort')ctrl.abort()
   else c.decide({...m,allow:scenario!=='reject'})
   assert.throws(()=>c.decide({...m,allow:true}))
  },ask:async()=>{
   calls++
   return {content:scenario==='invalid'?'nonsense':writes?'{"kind":"done","text":"ok","evidence":"new"}':'{"kind":"set","id":1,"text":"new"}'}
  }})
  const [{key}]=await c.list()
  assert.equal(c.take(key),target)
  assert.throws(()=>c.take(key))
  await c.run(t,target,{},false,ctrl.signal)
  assert.equal(writes,['approve','unchanged'].includes(scenario)?1:0)
  assert.equal(t.status,scenario==='approve'?'answered':['abort','reject'].includes(scenario)?'cancelled':'failed')
  if(scenario==='password')assert.equal(calls,0)
  if(scenario==='invalid')assert.equal(calls,2)
  if(scenario==='approve')assert.equal(t.evidence,'new')
  assert(!c.pending)
 })
}
// Local Q4 supplied the scenarios. Recalculate boundaries after reserving RAM / VRAM.
const G=1024**3,hw={threads:32,gpuFree:24*G,ramFree:64*G}
test('hardware policy preserves OS reservations and distinguishes CPU-only',()=>{
 assert.equal(fit(4*G,hw).mode,'gpu')
 assert.equal(fit(24*G,hw).mode,'hybrid')
 assert.equal(fit(7*G,{...hw,gpuFree:0}).mode,'cpu')
 assert.equal(fit(90*G,hw).mode,'insufficient')
 assert.equal(fit(0,hw).mode,'insufficient')
 assert.equal(fit(2*G,{...hw,gpuFree:G,ramFree:4*G}).mode,'insufficient')
 assert(fit(2*G,hw).threads<=12)
})
test('only pinned single-file weights offered; no arbitrary URLs',async()=>{
 const row={lfs:{sha256:'a'.repeat(64)},size:1024}
 const siblings=['m.q4.gguf','m-00001-of-00002.gguf','../file.gguf','test.py','mmproj-f16.gguf','dir/good.gguf'].map(rfilename=>({...row,rfilename}))
 assert.equal(candidates({siblings,sha:'b'.repeat(40)},hw).length,2)
 const store=new ModelStore(tmpdir())
 await assert.rejects(store.search('https://example.com/repo'))
 await assert.rejects(store.download('invalid'))
})
test('check exact content, size, GGUF header and cancellation',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'model-check-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 let n=0
 const testFile=(b,custom={},signal)=>receive(Readable.from([b]),join(dir,String(++n)),{bytes:b.length,sha:createHash('sha256').update(b).digest('hex'),...custom},()=>{},signal)
 const b=Buffer.from([71,71,85,70,3,0,0,0,0])
 await testFile(b)
 await assert.rejects(testFile(b,{sha:'0'.repeat(64)}))
 await assert.rejects(testFile(b,{bytes:1}))
 await assert.rejects(testFile(Buffer.from('not-gguf')))
 await assert.rejects(testFile(b,{},AbortSignal.abort()))
})
