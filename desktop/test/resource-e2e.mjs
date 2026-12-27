import {spawn} from 'node:child_process'
import {join} from 'node:path'
import {readFileSync,mkdirSync,writeFileSync,existsSync,renameSync} from 'node:fs'
import {once} from 'node:events'
import {test} from 'node:test'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {root} from '../runtime.mjs'
import {verifiedBrowserFile} from '../resources/three.mjs'
test('native shell inspects, prepares and rechecks the offline project',async()=>{
 const app=join(root,'..'),dir=join(app,'.qset-local/validation-v11'),path=join(dir,'渲染示例')
 assert.match(dir,/^F:/i)
 if(existsSync(dir))renameSync(dir,dir+'-'+randomUUID())
 mkdirSync(join(path,'lib'),{recursive:true})
 writeFileSync(join(path,'index.html'),'<script type="importmap">{"imports":{"three":"./lib/three.module.js"}}</script>')
 writeFileSync(join(path,'lib/three.module.js'),"// Three.js stub\nexport const REVISION='160-stub'; export const WebGLRenderer=class {};")
 writeFileSync(join(dir,'state.json'),JSON.stringify({projects:[{id:randomUUID(),name:'渲染示例',path,draft:'保留草稿'}],preferred:'',port:49715,autoLoad:false}))
 const host=spawn(join(app,'HO2 Agent.exe'),['--verify','--resources-e2e'],{cwd:app,windowsHide:true,stdio:'ignore'})
 const timer=setTimeout(()=>host.kill(),31000)
 try{await once(host,'exit')}finally{clearTimeout(timer)}
 const r=JSON.parse(readFileSync(join(dir,'native.json'))).args
 console.log(r)
 assert.ok(r.ok)
 assert.ok(verifiedBrowserFile(path,'lib/three.module.js'))
 assert.equal(JSON.parse(readFileSync(join(dir,'state.json'))).projects[0].draft,'保留草稿')
})
