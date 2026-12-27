import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {contract,needsEngineering,assignment,profile,assess,review,verifyAndRepair} from '../harness.mjs'
import {requirements,failureKey} from '../review-policy.mjs'
import {handoff} from '../handoff.mjs'
import {frames,saveFrames,readFrames,visualCheck} from '../experience.mjs'
const temp=t=>{
 const base=join(import.meta.dirname,'../../.qset-local')
 assert.match(base,/^F:\\/)
 const d=mkdtempSync(join(base,'harness-test-'))
 t.after(()=>rmSync(d,{recursive:true,force:true}))
 return d
}
const cfg={model:'synthetic',port:8080,backend:'test',context:32768,thinking:'none',maxTokens:1024}
test('No probing on greeting or ordinary engineering, bilingual request boundaries',()=>{
 for(const q of ['hello','我想了解如何修改界面？','不要修改网页','fix parser.js','build API'])assert.equal(needsEngineering(q),false)
 assert.equal(needsEngineering('请修改这个工程的界面并优化帧率'),true)
 assert.equal(needsEngineering('帮我做一个 FPS 游戏'),true)
 assert.equal(needsEngineering('Build a game with audio'),true)
 assert.deepEqual(requirements('FPS游戏，60fps，补上音频'),{visual:true,audio:true,performance:true})
 assert.equal(requirements('build a REST API').visual,false)
 assert.equal(requirements('设计 API').visual,false)
 assert.equal(assignment(contract('fix parser.js')).includes('分工审查'),false)
})
test('Calibration is scoped and repeated once per configuration, strict responses only',async t=>{
 const d=temp(t)
 let calls=0
 const ask=async(c,p)=>{
  calls++
  const question=p.messages[0].content
  if(p.tools)return {tool_calls:[{function:{name:'lookup',arguments:JSON.stringify({key:question.match(/key (\w+)/)[1]})}}]}
  const data=JSON.parse(question.match(/\[.+?\]/)[0])
  return {content:JSON.stringify([data.findIndex(x=>x!==0),data.filter(x=>x===0).length])}
 }
 const p=await profile(d,cfg,null,ask)
 assert.ok(p.logic&&p.tool)
 assert.equal((await profile(d,cfg,null,ask)).requests,0)
 for(const [k,v] of Object.entries({backend:'other',model:'other',context:16000,thinking:'low',port:8081,maxTokens:2048})){
  assert.equal((await profile(d,{...cfg,[k]:v},null,ask)).requests,2)
 }
 assert.equal(calls,14)
 const bad=await profile(d,{...cfg,model:'bad'},null,async()=>({content:'done'}))
 const h={...contract('请用子代理修复工程'),profile:bad};assignment(h)
 assert.equal(h.route,'分步核对')
})
test('Temporary outages never cache a negative score. Abort remains abort',async t=>{
 const d=temp(t),offline=async()=>{throw Error('busy')}
 assert.ok((await profile(d,cfg,null,offline)).unavailable)
 assert.ok((await profile(d,cfg,null,offline)).unavailable)
 await assert.rejects(profile(d,cfg,AbortSignal.abort(),offline),/abort/i)
})
const trial=()=>({start:Date.now(),question:'修改网页',mode:'engineering',harness:{...contract('修改网页'),attempts:[],retry:true,reviews:{},notes:{},history:[]}})
const fail=(name='amount',ms=8)=>[{label:'test',exit:1,output:'✖ '+name+' ('+ms+'ms)'}]
const green=[{label:'test',exit:0}]
const verify=(t,list,cb=async()=>{})=>verifyAndRepair(t,async()=>list.shift(),cb,()=>{},new AbortController().signal)
test('Independent failure followed by successful repair still requires visual evidence',async()=>{
 const t=trial();let turns=0
 await verify(t,[fail(),green],async text=>{assert.match(text,/amount/);turns++})
 assert.equal(turns,1)
 assert.equal(t.harness.attempts.length,2)
 assert.equal(assess(t),'pending')
 t.status='answered';t.end=Date.now()
 for(const bad of [{kind:'__proto__',result:'pass',note:'x'},{kind:'audio',result:'pass',note:'x'},{kind:'visual',result:'pass',note:' '}])assert.throws(()=>review(t,bad))
 review(t,{kind:'visual',result:'fail',note:'右侧遮挡'})
 assert.equal(t.harness.decision,'blocked')
 assert.match(handoff(t),/右侧遮挡/)
 assert.ok(contract('请继续修复上轮问题',t).needs.visual)
 review(t,{kind:'visual',result:'pass',note:'宽窄两次均可见'})
 assert.equal(t.harness.history.length,2)
 assert.equal(t.harness.decision,'accepted')
 assert.doesNotMatch(handoff(t),/amount|右侧遮挡/)
})
test('No unapproved retry or retry on interrupted checks, two identical failures stop',async()=>{
 for(const x of [{repair:false},{retry:false},{timeout:true},{aborted:true}]){
  const t=trial();Object.assign(t.harness,x)
  await verify(t,[[{...fail()[0],...x}]],async()=>assert.fail('extra turn'))
  assert.equal(t.harness.attempts.length,1)
  assert.equal(assess(t),'blocked')
 }
 const t=trial()
 await verify(t,[fail('c',10),fail('c',182),green])
 assert.match(t.harness.escalation,/同一检查/)
 assert.equal(t.harness.attempts.length,2)
 assert.notEqual(failureKey(fail('c')),failureKey(fail('d')))
 const second=trial()
 await verify(second,[fail('one'),fail('two')])
 assert.match(second.harness.escalation,/新反例/)
})
test('Handoff preserves Chinese, paths and pending criteria, excludes permissions and stale results',()=>{
 const t=trial();Object.assign(t,{approved:['danger'],sessionId:'secret',answer:'hidden'})
 t.harness.files=['F:\\项目\\main.mjs']
 const s=handoff(t)
 assert.match(s,/画面/);assert.ok(s.includes(t.harness.files[0]))
 assert.doesNotMatch(s,/secret|danger|hidden/)
 assert.equal(handoff({mode:'chat'}),'')
 assert.equal(contract('修改后端',t).needs.visual,false)
})
test('Visual evidence stays local and bounded. No text from a model is a review decision',async t=>{
 const d=temp(t)
 const data='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+CgHYAAAAASUVORK5CYII='
 assert.deepEqual(readFrames(d,saveFrames(d,[data])),[data])
 for(const invalid of [[],['https://example.org'],[data,data,data],['data:image/png;base64,AAAA']])assert.throws(()=>frames(invalid))
 assert.throws(()=>readFrames(d,'../example'))
 const text=await visualCheck(cfg,[data,data],async(c,p)=>{assert.equal(p.messages[0].content.length,3);return {content:'pass'}})
 assert.equal(text,'pass')
 const r=trial();r.quality='passed';assert.equal(assess(r),'pending')
})
