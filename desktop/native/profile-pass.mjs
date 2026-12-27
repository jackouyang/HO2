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
  if(m.output>5900||m.ms>149000)throw Error('extension reserve')
  const a=await localRequest(cfg,{messages:[{role:'system',content:system},{role:'user',content}],max_tokens:Math.min(limit,6200-m.output)},signal,Math.min(60000,159000-m.ms))
  io.journal(path('stream.jsonl'),{label,...a,used:meter()})
  return a.content||''
 }
 async function profile(where,label){
  const dir=path(label)
  const r=await playThrough({...ctx,root:where,logs:dir},Math.min(55000,152000-meter().ms))
  const frames=JSON.parse(read(join(dir,'frames.json')))
  const tail=frames.slice(1).map((f,i)=>({ms:Math.round(f[0]-frames[i][0]),points:f[2]-frames[i][2],draw:f[5],geometry:f[6],wave:f[1]})).sort((a,b)=>b.ms-a.ms).slice(0,12)
  const display=Number(r.text.match(/(?:wave|波次)\s*[:：]?\s*(\d+)/i)?.[1])
  const result={...r,tail,display,consistent:!Number.isFinite(display)||display===r.audit.waves.length}
  log('run',{label,result})
  return result
 }
 const healthy=r=>r.audit.verified&&r.won&&!r.faults.length
 const base=await profile(root,'before')
 if(!healthy(base)||meter().ms>76000)return log('stop',{why:'baseline invalid or insufficient reserve'})
 if(base.perf.stalls<2&&base.perf.worst<90&&base.consistent)return log('stop',{why:'satisfactory'})
 const current=Object.fromEntries(io.list(root).map(n=>[n,read(join(root,n))]))
 const names=Object.keys(current).filter(n=>n.endsWith('.js')&&n!=='entry.js')
 const src=names.map(n=>'\nFILE '+n+'\n'+current[n]).join('')
 const proof='全程实测 '+json(base)+'\n单位为毫秒；tail是最慢的帧，points是该帧计分变化。'+src
 const diag=await ask('diagnose','HO2 Native 深度复核。用整关测量和源码解释严重长帧。沿渲染、GPU资源、临时对象、着色器、场景状态变化检查，选择最有证据且能大幅缩短长帧的方案。再检查最终界面与真实关卡记录是否一致。保留完整视觉效果和难度，不得假造性能。给出具体最小修改建议，300字内。',proof,620)
 const trail=new Trail()
 trail.remember(current,0,'original')
 const failures=[]
 for(let i=0;i<2&&meter().ms<87000;i++){
  const raw=await ask('edit','你是HO2 Native的性能工程师。依据实测诊断修改产品。主目标显著减少最慢帧和连续卡顿，附带修复已证实的显示矛盾。保持原有视觉层次、功能、射击效果和玩法。禁止删减特效或敌人、降低分辨率、修改奖励或测试。只给出严格JSON编辑数组 [{"name":"文件名","find":"精确匹配的唯一原串","replace":"新内容"}]。匹配最短必要原文，最多八条。',proof+'\n审计 '+diag+'\n失败记录 '+json(failures),2350)
  const edits=editsFrom(raw)
  const proposal=trail.propose(current,edits.map(e=>({function:{name:'edit_file',arguments:json(e)}})),names)
  const tree={...current,...Object.fromEntries(proposal.edits.map(e=>[e.name,e.content]))}
  const valid=link(tree,read(join(root,'lib/three.module.js')))
  log('proposal',{i,edits,errors:proposal.errors,valid})
  if(!valid.ok||!proposal.edits.length){failures.push([proposal.errors,valid.error]);continue}
  const work=path('candidate'),ledger=path('candidate.jsonl')
  fs.cpSync(root,work,{recursive:true})
  for(const e of proposal.edits)if((await io.invoke(work,ledger,'write_file',e)).isError)throw Error('staging failure')
  const next=await profile(work,'after')
  const ok=healthy(next)&&base.audit.kills===next.audit.kills&&base.score===next.score&&next.consistent
  const fast=next.perf.stalls<base.perf.stalls&&next.perf.worst<base.perf.worst*.8&&next.perf.avg>=base.perf.avg
  if(!ok||!fast)return log('stop',{why:'no measurable gain or rule regression',ok,fast})
  if(meter().ms>139000)return log('stop',{why:'no review reserve'})
  const pics=[]
  for(const [where,label] of [[root,'original'],[work,'proposed']]){
   const g=await gallery(io.open,where,path(label),signal)
   if(!g?.data||g.faults.length)return log('stop',{why:'incomplete graphics check'})
   pics.push({type:'image_url',image_url:{url:'data:image/jpeg;base64,'+g.data}})
  }
  if(json(pics).length>119000)return log('stop',{why:'image context'})
  const assessment=await ask('visual','你是视觉回归验收员。比较两套相同顺序的游戏实拍图，后者为候选，检查爆炸、场景、武器是否明显丢失或退化。忽略随机位置差异。只输出 JSON {"regression":true,"reason":"说明"}，根据证据填写布尔值。',[{type:'text',text:'优化前后'},...pics],340)
  let verdict
  try{verdict=JSON.parse(assessment.match(/\{[\s\S]*\}/)[0])}catch{}
  if(verdict?.regression!==false)return log('stop',{why:'visual hold',verdict})
  await io.invoke(work,ledger,'test',{})
  if(!io.rows(ledger).at(-1)?.pass)return log('stop',{why:'smoke failed'})
  for(const e of proposal.edits)if((await io.invoke(root,ops,'write_file',e)).isError)throw Error('write failure')
  if(io.stamp(work)!==io.stamp(root))throw Error('revision mismatch')
  return log('stop',{why:'measured improvement',verdict,revision:io.stamp(root)})
 }
 log('stop',{why:'no viable edits'})
}
