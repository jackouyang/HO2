import {spawn} from 'node:child_process'
import {join} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {test} from 'node:test'
import {randomUUID} from 'node:crypto'
import {writeFileSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {root,models} from '../runtime.mjs'
import {Computer,drive} from '../computer.mjs'
import {local} from './loopback.mjs'

test('auto mode transfers a fresh value, stops on Confirm, preserves prior edits',async t=>{
 const dir=join(root,'../.qset-local/validation-mixed')
 mkdirSync(dir,{recursive:true})
 const create=(exe,args=[])=>{
  const p=spawn(join(root,exe),args,{cwd:dir,windowsHide:true,stdio:'ignore'})
  t.after(()=>p.kill())
  return p
 }
 const a=create('bin/WindowInbox.exe',['--verify']),b=create('test/WindowFixture.exe')
 await wait(620)
 const list=await drive({op:'list'})
 const src=list.find(w=>w.pid===a.pid),dest=list.find(w=>w.pid===b.pid)
 const read=async target=>(await drive({op:'observe',target})).items
 const value=(await read(src)).find(i=>/^HO2-/.test(i.name)).name
 assert.match(value,/^HO2-[A-F0-9]{6}$/)
 const port=Number(process.env.QSET_LIVE_PORT)||await local(t,body=>{
  const {history}=JSON.parse(body.messages.at(-1).content)
  return JSON.stringify(!history.length?{window:2,kind:'set',id:2,text:value}:{window:2,kind:'click',id:3})
 },16384)
 const model=(await models(port))[0],steps=[]
 const session=new Computer({note:()=>{},send:m=>{
  if(!m.step)return
  steps.push(m.step.control)
  session.decide({...m,allow:false})
 }})
 const job={id:randomUUID(),question:'从收件箱读出领取码，填到 WindowFixture 的 Order code，再点击 Confirm。',approval:'auto',count:0}
 await session.run(job,[{target:src,readOnly:true},{target:dest,readOnly:false}],{port,model},false,new AbortController().signal)
 const end=await read(dest)
 assert.equal(job.status,'cancelled',job.error)
 assert.equal(job.actions,1)
 assert.deepEqual(steps,['Confirm'])
 assert.equal(end.find(i=>i.role==='Edit').value,value)
 assert(end.some(i=>i.name==='Pending'))
 const result={model,value,attempted:steps,automatic:job.automatic,approvals:job.approvals,status:job.status,after:'Pending'}
 writeFileSync(join(dir,'result.json'),JSON.stringify(result))
 console.log(result)
})
