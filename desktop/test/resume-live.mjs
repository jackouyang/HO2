// Reopen an isolated mission-live run, check the same revision without sending a write prompt.
import {join,resolve,basename,dirname} from 'node:path'
import {mkdtempSync} from 'node:fs'
import assert from 'node:assert/strict'
import {ProjectFlow} from '../project-flow.mjs'
import {root,models,health} from '../runtime.mjs'
import {json,save} from '../workspace.mjs'
import {snapshotVersion,readPlan} from '../mission.mjs'
const data=resolve(process.argv[2])
assert.equal(dirname(data),resolve(root,'../.qset-local'))
assert.match(basename(data),/^v05-live-[a-zA-Z0-9]+$/)
const old=json(join(data,'run/meta.json')),p={id:'night',path:join(data,'清单')}
const dir=mkdtempSync(join(data,'resume-')),port=8080,selection=(await models(port))[0]
const c={port,selection,dsh:true,...await health(port,selection),options:{thinking:'none',maxTokens:4096}}
const question='继续验收，核对当前版本和上次验收记录。'
const before=snapshotVersion(p.path,readPlan(p.path))
const flow=new ProjectFlow({data,send(){},broadcast(){},notify:(t,k,text)=>console.log(k,text)})
try{
 const plan=flow.propose(p,c,{question},[old])
 assert.ok(plan.resume)
 const ticket=flow.consume(p,c,{token:plan.token,approved:['node --test'],journey:true,retry:false})
 const t={id:'resume',start:Date.now(),question,mode:'engineering',model:selection,count:0,answer:''}
 await flow.run(t,ticket,AbortSignal.timeout(90000),dir)
 const after=snapshotVersion(p.path,readPlan(p.path))
 const result={dir,decision:t.harness.decision,sessionReopened:t.sessionId===old.sessionId,resumed:t.harness.work.resumed,requests:t.count,unchanged:before.id===after.id,error:t.error}
 save(join(dir,'result.json'),result)
 console.log(result)
 assert.equal(result.decision,'accepted')
 assert(result.resumed&&result.sessionReopened&&result.unchanged&&result.requests===0)
}finally{await flow.stop()}
