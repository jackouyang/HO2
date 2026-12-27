import {describe,it} from 'node:test'
import assert from 'node:assert/strict'
import {ModelHub} from '../model-hub.mjs'

function fakeCore(){
 return {bridge:null,port:0,item:null,started:[],
  async start(name){this.bridge=true;this.port=1234;this.item={name};this.started.push(name);return{name}},
  async stop(){this.bridge=null;this.port=0;this.item=null}}
}

function fakeFind(hit=null){return async()=>hit}

function fakeCatalog(items=[],selected=''){return()=>({items,selected})}

describe('ModelHub',()=>{

 it('合并并发冷启动请求',async()=>{
  const core=fakeCore()
  let calls=0
  const find=async()=>{calls++;await new Promise(r=>setTimeout(r,20));return null}
  const catalog=fakeCatalog([{name:'m1',label:'模型一'}],'m1')
  const hub=new ModelHub({},()=>{},core,find,catalog)
  const [a,b]=await Promise.all([
   hub.acquire({preferred:'m1',explicit:true,auto:true},()=>{}),
   hub.acquire({preferred:'m1',explicit:true,auto:true},()=>{})
  ])
  assert.equal(calls,1)
  assert.equal(a,b)
  assert.equal(core.started.length,1)
 })

 it('外部命中时不接管所有权',async()=>{
  const core=fakeCore()
  const hit={port:9000,ids:['m1'],info:{}}
  const hub=new ModelHub({},()=>{},core,fakeFind(hit),fakeCatalog())
  const r=await hub.acquire({port:9000,preferred:'m1',explicit:false,auto:false},()=>{})
  assert.equal(r,hit)
  assert.equal(hub.owned,false)
  assert.equal(core.started.length,0)
 })

 it('拒绝显式替换外部端点',async()=>{
  const core=fakeCore()
  const hit={port:9000,ids:['m1'],info:{}}
  const hub=new ModelHub({},()=>{},core,fakeFind(hit),fakeCatalog())
  await assert.rejects(
   ()=>hub.acquire({port:9000,preferred:'m1',explicit:true,auto:true},()=>{}),
   /正在复用其他应用的模型/
  )
  assert.equal(core.started.length,0)
 })

 it('过期 stamp 在启动前被拒绝',async()=>{
  const core=fakeCore()
  const catalog=fakeCatalog([{name:'m1',label:'模型一',stamp:'old'}],'m1')
  const hub=new ModelHub({},()=>{},core,fakeFind(null),catalog)
  await assert.rejects(
   ()=>hub.acquire({preferred:'m1',stamp:'new',explicit:true,auto:true},()=>{}),
   /未找到可用的指定配置/
  )
  assert.equal(core.started.length,0)
 })

 it('禁用自动加载时不启动',async()=>{
  const core=fakeCore()
  const hub=new ModelHub({},()=>{},core,fakeFind(null),fakeCatalog())
  await assert.rejects(
   ()=>hub.acquire({preferred:'m1',explicit:false,auto:false},()=>{}),
   /本地模型未连接/
  )
  assert.equal(core.started.length,0)
 })

 it('取消加载中止进行中的启动',async()=>{
  const core=fakeCore()
  core.start=async (name,progress,signal)=>{
   core.started.push(name)
   await new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))
  }
  const hub=new ModelHub({},()=>{},core,fakeFind(),fakeCatalog([{name:'m1',label:'test'}],'m1'))
  const p=hub.acquire({name:'m1',auto:true},()=>{})
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(core.started.length,1)
  hub.cancel()
  await assert.rejects(p,/已取消加载/)
  assert.equal(hub.pending,null)
 })
})