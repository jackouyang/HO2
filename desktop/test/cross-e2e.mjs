import {spawn} from 'node:child_process'
import {join} from 'node:path'
import {readFileSync,mkdirSync,writeFileSync,existsSync,renameSync} from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'
import {once} from 'node:events'
import {test} from 'node:test'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {root,models} from '../runtime.mjs'
import {local} from './loopback.mjs'
import {drive} from '../computer.mjs'
test('cross-app native workflow, independent UIA readback',async t=>{
 const app=join(root,'..'),dir=join(app,'.qset-local/validation-v09')
 assert.match(dir,/^F:/i)
 const tag=' · '+randomUUID().slice(0,8)
 if(existsSync(dir))renameSync(dir,dir+'-'+randomUUID())
 mkdirSync(dir,{recursive:true})
 const port=Number(process.env.QSET_LIVE_PORT)||await local(t,body=>{
  const {windows,history}=JSON.parse(body.messages.at(-1).content)
  const text=windows[0].items.find(i=>/^HO2-/.test(i.name)).name
  const field=windows[1].items.find(i=>i.role==='Edit')
  const button=windows[1].items.find(i=>i.role==='Button'&&i.name==='核对领取码')
  return JSON.stringify({window:2,...[{kind:'set',id:field.id,text},{kind:'click',id:button.id},{kind:'done',text:'核对完成',evidence:'已核对 '+text}][history.length]})
 },16384)
 const preferred=(await models(port))[0],path=join(dir,'文件名工具')
 writeFileSync(join(dir,'state.json'),JSON.stringify({projects:[{id:randomUUID(),name:'文件名工具',path,draft:''}],preferred,port,autoLoad:false}))
 const host=spawn(join(app,'HO2 Agent.exe'),['--verify','--cross-e2e'],{cwd:app,windowsHide:true,stdio:'ignore',env:{...process.env,HO2_PRACTICE_VERIFY:'1',HO2_FIXTURE_ID:tag}})
 const timer=setTimeout(()=>host.kill(),60000)
 const exited=once(host,'exit')
 let source,receipt
 try{
  while(host.exitCode===null&&!host.killed){
   await wait(220)
   if(host.exitCode!==null)break
   const rows=(await drive({op:'list'})).filter(w=>w.title.endsWith(tag))
   if(rows.length!==2)continue
   const read=async name=>(await drive({op:'observe',target:rows.find(w=>w.app===name)})).items.map(i=>i.name)
   source??=(await read('WindowInbox')).find(n=>/^HO2-/.test(n))
   receipt=(await read('WindowLab')).find(n=>n.startsWith('已核对 '))
   if(receipt)break
  }
  await exited
 }finally{clearTimeout(timer);if(host.exitCode===null)host.kill()}
 const r=JSON.parse(readFileSync(join(dir,'native.json'))).args
 console.log(r)
 assert(r.ok)
 assert.match(source,/^HO2-[A-F0-9]{6}$/)
 assert.equal(receipt,'已核对 '+source)
 assert.equal(r.evidence,receipt)
 writeFileSync(join(dir,'check.json'),JSON.stringify({source,receipt,model:r.model,independentMatch:true}))
})
