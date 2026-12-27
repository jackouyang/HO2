// Opt-in. Uses actual installed Excel + Word and an existing loopback LLM.
import {spawn} from 'node:child_process'
import {join} from 'node:path'
import {readFileSync,mkdirSync,writeFileSync,existsSync,renameSync} from 'node:fs'
import {once} from 'node:events'
import {test} from 'node:test'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {root,models} from '../runtime.mjs'
test('real desktop application routing with local inference',{skip:!process.env.QSET_LIVE_PORT},async()=>{
 const app=join(root,'..'),dir=join(app,'.qset-local/validation-v10')
 assert.match(dir,/^F:/i)
 if(existsSync(dir))renameSync(dir,dir+'-'+randomUUID())
 mkdirSync(dir,{recursive:true})
 const port=Number(process.env.QSET_LIVE_PORT)
 const preferred=(await models(port))[0],path=join(dir,'文件名工具')
 writeFileSync(join(dir,'state.json'),JSON.stringify({projects:[{id:randomUUID(),name:'文件名工具',path,draft:''}],preferred,port,autoLoad:false}))
 const host=spawn(join(app,'HO2 Agent.exe'),['--verify','--real-e2e'],{cwd:app,windowsHide:true,stdio:'ignore'})
 const timer=setTimeout(()=>host.kill(),125000)
 try{await once(host,'exit')}finally{clearTimeout(timer)}
 const r=JSON.parse(readFileSync(join(dir,'native.json'))).args
 console.log(r)
 assert(r.ok)
 const out=join(dir,'runs',r.id,'delivery')
 for(const file of ['Table.xlsx','Brief.docx'])assert.equal(readFileSync(join(out,file)).subarray(0,2).toString(),'PK')
})
