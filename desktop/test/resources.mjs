import {test} from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync,rmSync,existsSync,symlinkSync,copyFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {root} from '../runtime.mjs'
import {ResourceManager} from '../resources/manager.mjs'
import {hash} from '../workspace.mjs'
import {lease,snapshotVersion} from '../mission.mjs'
import {vault,transaction,load,sharedRoot} from '../resources/storage.mjs'
import {lockCheck} from '../resources/npm.mjs'
import {local} from './loopback.mjs'
import {ProjectFlow} from '../project-flow.mjs'
const entry='lib/three.module.js'
const stub="// Three.js stub\nexport const REVISION='160-stub'; export const WebGLRenderer=class {};"
const html='<script type="importmap">{"imports":{"three":"./lib/three.module.js"}}</script>'
const seed=join(sharedRoot,'Libraries/three/0.170.0')
function fixture(t){
 const base=join(root,'../.qset-local')
 mkdirSync(base,{recursive:true})
 const data=mkdtempSync(join(base,'resources-')),home=join(data,'shared'),project=join(data,'project')
 mkdirSync(join(project,'lib'),{recursive:true})
 const write=(k,s)=>writeFileSync(join(project,k),s)
 t.after(()=>rmSync(data,{recursive:true,force:true,maxRetries:4}))
 return {data,home,project,write,manager:new ResourceManager({home,roots:[]})}
}
test('status is read only, respects explicit versions and rejects conflicts',async t=>{
 const {project,home,manager,write}=fixture(t)
 write('index.html',html);write(entry,stub);write('requirements.md','Three.js r160')
 assert.match(manager.status(project).rows[0][0],/0\.160/)
 assert.ok(!existsSync(home))
 write('package.json',JSON.stringify({dependencies:{three:'^0.170.0'}}))
 await assert.rejects(manager.sync(project),/版本冲突/)
 assert.equal(load(project,entry).toString(),stub)
})
test('no inferred downloads or overwrite of unknown content',async t=>{
 const {project,home,manager,write}=fixture(t)
 write('main.js','import "local-unknown/subpath"')
 assert.deepEqual((await manager.sync(project,{online:true})).unknown,['local-unknown'])
 assert.ok(!existsSync(home))
 write('index.html',html);write(entry,stub+'\nexport const authored=123;')
 await assert.rejects(manager.sync(project),/保留/)
 write('index.html',html);write(entry,'// local change')
 await assert.rejects(manager.sync(project),/保留/)
 write('index.html',html.replace('./lib','../lib'))
 await assert.rejects(manager.sync(project),/其他来源/)
})
test('tampered cache, untrusted download and interrupted writes',async t=>{
 const {project,home,manager,write}=fixture(t)
 write('index.html',html);write(entry,stub)
 vault(home)
 mkdirSync(join(home,'Libraries/three/0.170.0'),{recursive:true})
 writeFileSync(join(home,'Libraries/three/0.170.0/three.module.min.js'),'bad')
 let calls=0
 manager.download=async()=>{calls++;return Buffer.from('bad')}
 assert.match((await manager.sync(project)).warnings[0],/离线/)
 assert.equal(calls,0)
 assert.match((await manager.sync(project,{online:true})).warnings[0],/SHA-256/)
 assert.equal(calls,1)
 const ctrl=new AbortController();ctrl.abort()
 await assert.rejects(manager.sync(project,{signal:ctrl.signal}),/abort/i)
 assert.equal(load(project,entry).toString(),stub)
})
test('curated assets hash, isolation, junction protection and rollback',async t=>{
 const {home,manager,project,write,data}=fixture(t)
 vault(home)
 const source='Assets/icon.png',target='assets/icon.png',sha256=hash('safe')
 writeFileSync(join(home,source),'safe')
 write('ho2.resources.json',JSON.stringify({files:[{source,target,sha256}]}))
 assert.equal((await manager.sync(project)).items[0].changed.length,1)
 assert.equal((await manager.sync(project)).items[0].changed.length,0)
 write(target,'mine')
 await assert.rejects(manager.sync(project),/不同内容/)
 assert.equal(load(home,source).toString(),'safe')
 assert.throws(()=>transaction(project,home,[{key:target,old:Buffer.from('mine'),data:Buffer.from('x')},{key:'../oops',data:Buffer.from('y')}],new AbortController().signal))
 assert.equal(load(project,target).toString(),'mine')
 symlinkSync(data,join(project,'jump'),'junction')
 assert.throws(()=>load(project,'jump/icon.png'),/链接/)
 assert.throws(()=>manager.status(home),/互相包含/)
 const release=lease(project)
 try{assert.throws(()=>lease(project),/正在写入/)}finally{release()}
})
test('npm blocks foreign sources, invalid locks, and keeps existing dependencies',async t=>{
 const {project,write,manager}=fixture(t)
 for(const spec of ['file:../secret','git+ssh://host/t','https://example.org/pkg.tgz','npm:unrelated@1']){
  write('package.json',JSON.stringify({dependencies:{foo:spec}}))
  await assert.rejects(manager.sync(project),/版本/)
 }
 assert.throws(()=>lockCheck({lockfileVersion:3,packages:{'':{},'node_modules/foo':{version:'1.0.0',resolved:'https://example.org/xx'}}}),/公共来源/)
 write('package.json','{"dependencies":{"foo":"^1.0.0"}}')
 mkdirSync(join(project,'node_modules/foo'),{recursive:true})
 write('node_modules/foo/package.json','{"version":"2.0.0"}')
 assert.match((await manager.sync(project)).warnings[0],/保留现场/)
 assert.equal(load(project,'node_modules/foo/package.json').toString(),'{"version":"2.0.0"}')
})
test('real local copy, backup, second disconnected project, independent snapshot',{skip:!existsSync(join(seed,'LICENSE'))},async t=>{
 const {project,home,data,manager,write}=fixture(t)
 write('index.html',html);write(entry,stub)
 const sibling=join(data,'old/vendor')
 mkdirSync(sibling,{recursive:true})
 for(const f of ['LICENSE','three.module.min.js'])copyFileSync(join(seed,f),join(sibling,f))
 manager.roots=[data]
 const result=await manager.sync(project)
 assert.equal(result.items[0].origin,'本机项目')
 assert.equal(load(result.backup,entry).toString(),stub)
 const version=snapshotVersion(project)
 assert.equal(version.files[entry],hash(load(project,entry)))
 manager.roots=[]
 const second=join(data,'other')
 mkdirSync(second)
 const next=await manager.sync(second,{question:'Three.js'})
 assert.equal(next.items[0].origin,'共享缓存')
 write(entry,'local edit')
 assert.notEqual(snapshotVersion(project).id,version.id)
 assert.equal(hash(load(second,'vendor/three.module.min.js')),version.files[entry])
 assert.equal(hash(load(home,'Libraries/three/0.170.0/three.module.min.js')),version.files[entry])
})
for(const writes of [true,false])test('preflight before model turn, implementation delivered = '+writes,{skip:!existsSync(join(seed,'LICENSE'))},async t=>{
 const {data,project,write}=fixture(t)
 write('brief.md','使用 Three.js + WebGL2 写本地页面')
 const dir=join(data,'run');mkdirSync(dir)
 const seen=[]
 const port=await local(t,b=>{if(!b.stream)return 'Checked';seen.push(JSON.stringify(b.messages));return writes&&seen.length===1?{name:'write',args:{file_path:'index.html',content:'<p>implemented</p>'}}:'Checked'},65536)
 const flow=new ProjectFlow({data,send:()=>{},notify:()=>{},broadcast:()=>{}})
 const p={id:'fixture',path:project},c={port,selection:'stub-a',dsh:true,capacity:65536,options:{thinking:'none',maxTokens:2048}}
 const ticketFor=question=>flow.consume(p,c,{token:flow.propose(p,c,{question}).token,approved:[],resourceMode:'offline'})
 assert.equal(ticketFor('只读分析依赖').resourceMode,'off')
 const question='按 brief.md 开发页面',ticket=ticketFor(question)
 const task={id:'test',start:Date.now(),question,mode:'engineering',model:c.selection,count:0,answer:''}
 try{
  await flow.run(task,ticket,AbortSignal.timeout(20000),dir)
  if(writes){
   assert.equal(task.status,'answered',JSON.stringify([task.error,task.records,seen.map(x=>x.slice(-80))]))
   assert.equal(load(project,'index.html').toString(),'<p>implemented</p>')
  }else{
   assert.equal(task.status,'failed')
   assert.match(task.error,/未检测到项目文件变更/)
  }
  assert.match(seen.join(' '),/vendor\/three.module.min.js/)
  assert.ok(task.resources.items[0].changed.length)
 }finally{await flow.stop()}
})
test('live public npm with transitive dependency, lock, offline restore, r160 pins',{skip:process.env.HO2_RESOURCE_LIVE!=='1'},async t=>{
 const {data,project,write,manager}=fixture(t)
 const manifest=JSON.stringify({name:'alpha',version:'2.0.0',dependencies:{'is-odd':'3.0.1'},scripts:{install:'exit 1'}})
 write('package.json',manifest)
 write('.npmrc','registry=https://example.invalid')
 const first=await manager.sync(project,{online:true})
 assert.deepEqual(first.warnings,[])
 assert.equal(first.items[0].origin,'npm 注册表')
 const second=join(data,'other')
 mkdirSync(second)
 for(const key of ['package.json','package-lock.json'])copyFileSync(join(project,key),join(second,key))
 const next=await manager.sync(second)
 assert.deepEqual(next.warnings,[])
 assert.equal(next.items[0].origin,'共享缓存')
 assert.equal(next.items[0].lock,first.items[0].lock)
 assert.equal(JSON.parse(load(second,'package-lock.json')).name,'alpha')
 assert.equal(createRequire(join(second,'package.json'))('is-odd')(3),true)
 const third=join(data,'web')
 mkdirSync(third)
 const download=await manager.sync(third,{question:'Three.js r160',online:true})
 assert.deepEqual(download.warnings,[])
 assert.equal(download.items[0].origin,'公共下载')
 assert.equal(download.items[0].version,'0.160.0')
})
