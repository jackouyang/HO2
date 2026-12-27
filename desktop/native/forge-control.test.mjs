import test from 'node:test'
import assert from 'node:assert/strict'
import {Allowance,Limit,finishBuild} from './forge-control.mjs'
import {Forge,Model} from './forge.mjs'
test('missing usage burns the reservation and excess fails closed',()=>{
 const b=new Allowance({output:500})
 assert.equal(b.grant(400),400);b.settle(200)
 assert.equal(b.grant(600),300);b.settle()
 assert.equal(b.unknown,1);assert.throws(()=>b.grant(1),Limit)
 const a=new Allowance({output:1000});a.grant(200);assert.throws(()=>a.settle(201),Limit)
 assert.throws(()=>new Allowance({start:1}).grant(200),Limit)
})
test('stream retries share a hard output ceiling',async t=>{
 const seen=[],model=new Model({model:'local',budget:new Allowance({output:800}),images:false})
 t.mock.method(globalThis,'fetch',async(url,opt)=>{
  const b=JSON.parse(opt.body);seen.push(b.max_tokens)
  const x={model:'local',choices:[{delta:{content:seen.length===1?'':'done'},finish_reason:'stop'}],usage:{prompt_tokens:3,completion_tokens:400}}
  return new Response('data: '+JSON.stringify(x)+'\n\ndata: [DONE]\n')
 })
 assert.equal(await model.ask('check','question'),'done')
 await assert.rejects(model.ask('repair','question'),Limit)
 assert.deepEqual(seen,[800,400]);assert.equal(model.usage.output,800)
})
test('text-only model never receives images, browser checks remain available',async()=>{
 const rows=[],self={model:{images:false},note(){},log:o=>rows.push(o)},best={r:{screen:{mean:41},shots:{menu:'a.jpg'}}}
 assert.equal(await Forge.prototype.polish.call(self,best),best)
 assert.equal(rows[0].mode,'metrics-only')
 const m=new Model({images:false})
 await assert.rejects(m.once('bad',[{content:[{type:'image_url'}]}]),/图片/)
 assert.equal(m.usage.calls,0)
})
test('at reserve threshold the measured build survives',async()=>{
 const model={budget:new Allowance({output:220})},best={tag:'still good'}
 assert.equal(await finishBuild({model,log(){}},best),best)
})
