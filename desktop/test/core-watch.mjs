import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {createServer} from 'node:http'
import {mkdtempSync,mkdirSync,writeFileSync} from 'node:fs'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {root} from '../runtime.mjs'
import {matchFile} from '../studio-core.mjs'
import {discoverModel} from '../model-hub.mjs'
import {capacityOf} from '../context.mjs'
test('Studio Core capacity survives ownership, legacy standalone remains 8K',()=>{
 const c={capacity:524288,owned:true,managed:'studio-profile.json'}
 assert.equal(capacityOf(c),524288)
 assert.equal(capacityOf({...c,legacy:true}),8192)
 assert.equal(capacityOf({...c,capacity:undefined}),8192)
})

test('GGUF matching uses full path, returns all compatible profiles, skips unavailable files',()=>{
 const items=['fast','vision','missing'].map(name=>({name,modelPath:'F:/models/one.gguf',reason:name==='missing'?'missing':''}))
 assert.deepEqual(matchFile('f:\\MODELS\\one.gguf',items),['fast','vision'])
 for(const p of ['F:/two/one.gguf','F:/models/one.exe','one.gguf'])assert.throws(()=>matchFile(p,items))
})

test('watched external endpoint disappears and returns without a restart or automatic inference',{timeout:26000},async t=>{
 let id='fixture-a',count=0
 const server=createServer((req,res)=>{
  if(req.method!=='GET')count++
  res.setHeader('Content-Type','application/json')
  res.end(JSON.stringify(req.url==='/health'?{model:id,loaded:true,max_context:8192}:{data:[{id}]}))
 })
 const listen=async port=>{server.listen(port,'127.0.0.1');await once(server,'listening')}
 await listen(0)
 t.after(()=>{server.closeAllConnections();server.close()})
 const port=server.address().port
 const data=mkdtempSync(join(root,'../.qset-local/watch-')),path=join(data,'p')
 mkdirSync(path)
 writeFileSync(join(data,'state.json'),JSON.stringify({port,projects:[{id:'1',path,name:'qa',draft:'preserved'}],autoLoad:false}))
 const p=spawn(process.execPath,[join(root,'main.mjs')],{env:{...process.env,QSET_DATA:data},windowsHide:true,stdio:['pipe','pipe','inherit']})
 t.after(()=>p.kill())
 const messages=new Map()
 let n=0
 const rpc=(op,args={})=>new Promise((resolve,reject)=>{
  messages.set(++n,m=>m.error?reject(Error(m.error)):resolve(m.result))
  p.stdin.write(JSON.stringify({id:n,op,args})+'\n')
 })
 createInterface({input:p.stdout}).on('line',s=>{const m=JSON.parse(s);messages.get(m.id)?.(m);messages.delete(m.id)})
 const match=async expected=>{
  for(let j=0;j<86;j++){
   const s=await rpc('hello')
   assert.equal(s.connection.owned,false)
   assert.equal(s.project.draft,'preserved')
   if(s.connection.selection===expected)return
   await new Promise(resolve=>setTimeout(resolve,100))
  }
  assert.fail('missing connection change '+expected)
 }
 assert.equal((await rpc('connect')).selection,id)
 await assert.rejects(rpc('shutdown'),/外部模型/)
 server.closeAllConnections();server.close();await once(server,'close')
 await match('')
 id='fixture-b';await listen(port)
 await match(id)
 p.stdin.end();await once(p,'close')
 assert.deepEqual((await discoverModel(port,id)).ids,[id])
 assert.equal(count,0)
})
