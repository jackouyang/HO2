import fs from 'node:fs'
import {join} from 'node:path'
import {localRequest} from '../harness.mjs'
import {playThrough} from './campaign-host.mjs'
import {gallery} from './five-probe.mjs'
import {editsFrom} from './field-lab.mjs'
import {Trail} from './trail.mjs'
import {link} from './segments.mjs'
const json=JSON.stringify
export async function run(ctx){
 const {io,start,root,ops,logs,signal,cfg}=ctx
 const path=n=>join(logs,n),read=f=>fs.readFileSync(f,'utf8')
 const meter=()=>({ms:Date.now()-start,output:io.rows(path('api.jsonl')).reduce((s,t)=>s+(t.usage?.completion_tokens||0),0)})
 const log=(event,data)=>io.journal(path('decisions.jsonl'),{event,...data})
 const ask=async(label,system,content,limit)=>{
  const m=meter()
  if(m.output>3850||m.ms>82000)throw Error('extension reserve')
  const a=await localRequest(cfg,{messages:[{role:'system',content:system},{role:'user',content}],max_tokens:Math.min(limit,4300-m.output)},signal,Math.min(60000,85000-m.ms))
  io.journal(path('stream.jsonl'),{label,...a,used:meter()})
  return a.content||''
 }
 async function profile(where,label){
  const dir=path(label)
  const r=await playThrough({...ctx,root:where,logs:dir},Math.min(42000,89000-meter().ms))
  const frames=JSON.parse(read(join(dir,'frames.json')))
  const tail=frames.slice(1).map((f,i)=>({ms:Math.round(f[0]-frames[i][0]),points:f[2]-frames[i][2],draw:f[5],geometry:f[6],wave:f[1]})).sort((a,b)=>b.ms-a.ms).slice(0,12)
  const display=Number(r.text.match(/(?:wave|波次)\s*[:：]?\s*(\d+)/i)?.[1])
  const result={...r,tail,display,consistent:!Number.isFinite(display)||display===r.audit.waves.length}
  log('run',{label,result})
  return result
 }
 const healthy=r=>r.audit.verified&&r.won&&!r.faults.length
 const prior=JSON.parse(read('profile.json'))
 if(prior.initial!==io.stamp(root)||prior.outcome?.ok!==true||prior.outcome.fast!==false)throw Error('requires a mixed outcome')
 const files=io.rows('extension/decisions.jsonl').find(t=>t.edits).edits
 const report=prior.runs.map(t=>({text:t.text,tail:t.tail,perf:t.perf,score:t.score,kills:t.audit.kills}))
 const base=prior.runs[0]
 const equal=r=>r.won&&r.audit.verified&&r.audit.kills===base.audit.kills&&r.score===base.score&&r.consistent&&!r.faults.length
 const subset=files.filter(t=>/^[\w.]+\.(?:textContent|innerText)\s*=/.test(t.find.trim())&&t.find.split('=')[0]===t.replace.split('=')[0]&&!/[;{}]/.test(t.replace.trim().replace(/;$/,'')))
 const tree=()=>Object.fromEntries(io.list(root).map(n=>[n,read(join(root,n))]))
 async function trial(edits,label){
  const current=tree()
  const proposal=new Trail().propose(current,edits.map(e=>({function:{name:'edit_file',arguments:json(e)}})),Object.keys(current))
  log('proposal',{label,edits,errors:proposal.errors})
  if(!proposal.edits.length)return
  const src={...current,...Object.fromEntries(proposal.edits.map(e=>[e.name,e.content]))}
  if(!link(src,read(join(root,'lib/three.module.js'))).ok)return
  const work=path(label+'-src')
  fs.cpSync(root,work,{recursive:true})
  for(const e of proposal.edits)if((await io.invoke(work,path(label+'.jsonl'),'write_file',e)).isError)return
  const result=await profile(work,label)
  return {result,work,proposal}
 }
 async function accept(candidate){
  for(const e of candidate.proposal.edits)if((await io.invoke(root,ops,'write_file',e)).isError)throw Error('write failure')
  if(io.stamp(root)!==io.stamp(candidate.work))throw Error('wrong revision')
  log('adopt',{revision:io.stamp(root),files:candidate.proposal.changed})
 }
 const display=subset.length?await trial(subset,'isolated'):null
 if(!display||!equal(display.result))return log('stop',{why:'isolated change not verified'})
 await accept(display)
 if(meter().ms>39300)return log('stop',{why:'reserve'})
 const src=tree()
 const scope=Object.keys(src).filter(f=>f.endsWith('.js')&&f!=='entry.js'&&!subset.some(x=>x.name===f))
 const proof='整局优化前后 '+json(report)+'\n上一组性能改动未达到目标 '+json(files.filter(t=>!subset.includes(t)))+'\n当前产品 '+scope.map(n=>'FILE '+n+'\n'+src[n]).join('\n')
 const reply=await ask('redirect','HO2 Native 性能复核。前一方案实测未显著改善长帧，不要重复。根据运行时卡顿时间分布与源码，重新推断首要开销的来源，选择不同的低风险改法。只优化特效性能。保留所有玩法、特效、亮度和渲染质量，禁止删减或绕过。只输出严格 JSON 编辑数组 [{"name":"文件名","find":"最短唯一原串","replace":"新内容"}]。',proof,2300)
 const edits=editsFrom(reply).filter(e=>scope.includes(e.name))
 if(meter().ms>46600)return log('stop',{why:'reserve'})
 const perf=await trial(edits,'redirect')
 if(!perf||!equal(perf.result))return log('stop',{why:'invalid or failed replay'})
 const p=perf.result.perf
 const fast=[base,display.result].every(t=>p.worst<t.perf.worst*.8&&p.stalls<t.perf.stalls&&p.avg>=t.perf.avg)
 if(!fast||meter().ms>78300)return log('stop',{why:'no clear gain or review reserve',fast})
 const pics=[]
 for(const [where,label] of [[root,'current'],[perf.work,'new']]){
  const g=await gallery(io.open,where,path(label),signal)
  if(!g?.data||g.faults.length)return log('stop',{why:'image failure'})
  pics.push({type:'image_url',image_url:{url:'data:image/jpeg;base64,'+g.data}})
 }
 if(json(pics).length>119000||meter().ms>81200)return log('stop',{why:'review reserve'})
 const verdict=await ask('visual','比较前后两套实拍场景。优化版是否丢失可见效果或画面退化？返回严格JSON {"regression":true,"reason":"依据"}。',[{type:'text',text:'旧版、新版'},...pics],300)
 let assessment
 try{assessment=JSON.parse(verdict.match(/\{[\s\S]*\}/)[0])}catch{}
 if(assessment?.regression!==false)return log('stop',{why:'visual veto'})
 await accept(perf)
 log('stop',{why:'clear measured gain',assessment})
}
