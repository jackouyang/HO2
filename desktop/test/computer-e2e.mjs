import {spawn} from 'node:child_process'
import {join} from 'node:path'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'
import {once} from 'node:events'
import {test} from 'node:test'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {root,models} from '../runtime.mjs'
import {local} from './loopback.mjs'
import {drive} from '../computer.mjs'

test('real Windows window • operator • confirmation • verification',async t=>{
 const app=join(root,'..'),dir=join(app,'.qset-local/validation-v08')
 mkdirSync(dir,{recursive:true})
 assert.match(dir,/^F:/i)
 const fixture=spawn(join(root,'test/WindowFixture.exe'),[],{cwd:dir,windowsHide:true,stdio:'ignore'})
 t.after(()=>fixture.kill())
 await wait(800)
 const target=(await drive({op:'list'})).find(w=>w.pid===fixture.pid)
 assert.equal(target.app,'WindowFixture')
 const live=!!process.env.QSET_LIVE_PORT
 let step=0
 const port=live?Number(process.env.QSET_LIVE_PORT):await local(t,()=>JSON.stringify([
  {kind:'set',id:2,text:'HO2-147'},{kind:'click',id:3},{kind:'done',text:'已确认',evidence:'Confirmed HO2-147'}
 ][step++]),16384)
 const preferred=(await models(port))[0]
 const path=join(dir,'文件名工具')
 writeFileSync(join(dir,'state.json'),JSON.stringify({projects:[{id:randomUUID(),name:'文件名工具',path,draft:'',memory:target.title}],preferred,port,autoLoad:false}))
 writeFileSync(join(dir,'native.json'),'{}')
 const host=spawn(join(app,'HO2 Agent.exe'),['--verify','--computer-e2e',...(live?['--local-e2e']:[])],{cwd:app,windowsHide:true,stdio:'ignore'})
 const timer=setTimeout(()=>host.kill(),75000)
 try{await once(host,'exit')}finally{clearTimeout(timer)}
 const r=JSON.parse(readFileSync(join(dir,'native.json'))).args
 console.log(r)
 assert(r?.ok)
 const result=await drive({op:'observe',target,image:true})
 assert(result.items.some(i=>i.name===r.evidence))
 const before=await drive({op:'observe',target})
 await drive({op:'act',target,stamp:before.stamp,id:2,kind:'set',text:'Other'})
 await assert.rejects(drive({op:'act',target,stamp:before.stamp,id:3,kind:'click'}),/变化/)
 assert((await drive({op:'observe',target})).items.some(i=>i.name===r.evidence))
 const edited=await drive({op:'observe',target})
 await drive({op:'act',target,kind:'enter',stamp:edited.stamp,id:2})
 const state=await drive({op:'observe',target,image:true})
 assert(state.items.some(i=>i.name==='Entered Other'))
 const [left,top,w,h]=state.items.find(i=>i.name==='Confirm').bounds
 const point={op:'act',target,kind:'point',stamp:state.stamp,x:Math.round((left+w/2)*1000/state.width),y:Math.round((top+h/2)*1000/state.height)}
 await assert.rejects(drive({...point,frame:result.image}),/画面已变化/)
 await drive({...point,frame:state.image})
 assert((await drive({op:'observe',target})).items.some(i=>i.name==='Confirmed Other'))
 const set=async (stamp,text)=>drive({op:'act',target,kind:'set',id:2,stamp,text})
 const prefix='A'.repeat(200)
 await set((await drive({op:'observe',target})).stamp,prefix+'1')
 const long=await drive({op:'observe',target})
 await set(long.stamp,prefix+'2')
 await assert.rejects(set(long.stamp,'replacement'),/变化/)
})
