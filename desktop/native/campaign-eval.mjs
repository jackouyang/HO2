import fs from 'node:fs'
import {join} from 'node:path'
import {localRequest} from '../harness.mjs'
import {permit} from './budget.mjs'
import {drive,campaign,gallery} from './five-probe.mjs'
import {survival,stress,exposure,findings as issues,editsFrom} from './field-lab.mjs'

const json=JSON.stringify
const role=(role,content)=>({role,content})
const fail=(r,keys)=>keys.filter(k=>r.issues.includes(k))
const readable=r=>Math.min(...(r.visual||[]).map(s=>s.readableCells+Math.min(1,s.mean/48)*20-20*s.dark-40*s.clipped))
export function gain(old,next,keys){
 if(next.faults.length||next.issues.some(k=>!old.issues.includes(k)))return false
 if(fail(old,keys).length>fail(next,keys).length)return true
 return keys.includes('lighting')&&next.visual?.length===2&&readable(next)>readable(old)+4
}
export async function accept(ctx){
 const {io,root,logs,ops,prompt,cfg,signal,tree,validate,save,tools,meter,memory}=ctx
 const {journal,rows,stamp}=io
 const log=(event,data)=>journal(join(logs,'decisions.jsonl'),{event,revision:stamp(root),...data})
 const history=[]
 const room=()=>{const m=meter();return m.ms<287000&&m.tokens<24200&&m.calls<33}
 const ask=async(label,system,content,cap,edit=false)=>{
  signal.throwIfAborted()
  const grant=permit(edit?'repair':'vision',meter(),cap)
  const answer=await localRequest(cfg,{messages:[role('system',system),role('user',content)],max_tokens:grant.cap,...(edit?{tools,tool_choice:'auto'}:{})},signal,grant.timeout)
  const actual=meter(),spent=actual.tokens-grant.used.tokens,stop=rows(join(logs,'api.jsonl')).at(-1).stop
  if(actual.calls!==grant.used.calls+1||spent>grant.cap)throw Error('usage discrepancy')
  journal(join(logs,'stream.jsonl'),{turn:actual.calls,stage:label,stop,...answer})
  journal(join(logs,'budget.jsonl'),{...grant,actual,spent,label})
  return answer
 }
 let seq=0
 const folder=label=>join(logs,'arena',String(++seq).padStart(2,'0')+'-'+label)
 async function run(where,test,label){
  signal.throwIfAborted()
  const dir=folder(label+'-'+test),candidate=stamp(where)
  let r
  try{r=await ({drive,stress,survival,exposure,combat:campaign}[test])(io.open,where,dir,signal,Math.min(76000,397000-meter().ms))}
  catch(e){signal.throwIfAborted();r={error:e.message.slice(0,300)}}
  if(stamp(where)!==candidate)throw Error('revision changed during play')
  const findings=issues(test,r)
  const result={test,r,issues:findings}
  log('play',{id:dir.split(/[\\/]/).pop(),candidate,...result})
  return result
 }
 async function vision(where,extra){
  const dir=folder('visual')
  const picture=await gallery(io.open,where,dir,signal).catch(()=>null)
  if(!picture?.data)return null
  const a=await ask('vision','你是独立技术美术。按实拍左上出生、右上瞄准、左下触发后、右下稍晚四张图，分别给场景材质和空间层次、第一人称装备与目标辨识、爆炸演化与光照可信度打0到5整数分，4为满意。不要按需求文字想象。光有色块或简单球体不能高分。指出最影响体验的具体视觉缺陷。严格JSON {"scores":[0,0,0],"issue":""}。',[{type:'text',text:'实测 '+json(extra).slice(0,1500)},{type:'image_url',image_url:{url:'data:image/jpeg;base64,'+picture.data}}],400)
  let v
  try{v=JSON.parse(a.content.match(/\{[\s\S]*\}/)[0])}catch{return null}
  if(v.scores?.length!==3||!v.scores.every(x=>Number.isInteger(x)&&x>=0&&x<=5))return null
  log('vision',{id:dir.split(/[\\/]/).pop(),candidate:stamp(where),v})
  return v
 }
 const groups={
  defense:[['defense'],['encounter.js'],'静止承受连续攻击。数值为生命、护盾、游戏状态、每个敌人的ID和攻击力及距离。验证连续相同攻击在资源耗尽前后规则一致。'],
  motion:[['direction','collision'],['control.js','scene.js'],'两次朝向下W前S后D右A左有符号位移均应为正。贴墙应停或滑动，不得进入实体。'],
  lighting:[['lighting'],['scene.js','art.js'],'照片亮度0至255。两个视角都应保留光影层次，有足够中间调和可辨识的天空与地面。目标平均60至120，低于16的比例小于一半，至少一半格子可见。'],
  device:[['device','rules','runtime'],['effect.js','encounter.js','loop.js'],'实测依次瞄准活装置并击破，再次朝同一点射击。before/hit/repeat表示分数、能量和存活敌人数。检查目标生命周期、射击资源消耗、每个目标只有一次奖励。'],
  controls:[['weapon','zoom'],['equipment.js','control.js','scene.js'],'右键长按实测视野应当收窄。weaponParts 是相机或装备下实际在场景和视锥内的网格数。检查渲染链与操作接入。'],
  load:[['performance'],['effect.js','scene.js'],'1080p 目标60帧。根据实测定位连续特效的长帧、资源与绘制开销。保留爆炸丰富度和时序，不能删效果、降分辨率、改难度或改变规则。'],
  victory:[['campaign','rules','runtime'],['encounter.js','loop.js','effect.js'],'真实连打五波，检查目标扣血、击杀、积分、资源、波次、胜利和重开。last 为时间、波次、活敌数、分数、HP、能量、最近敌人HP。禁止绕过实战。'],
  polish:[[],['scene.js','art.js','equipment.js','effect.js'],'只针对图像评审的最弱项，用渲染代码做显著可见的改善。']
 }
 function cost(p){return p?Math.max(0,p.draws-300)/4+Math.max(0,p.worst-50)+Math.max(0,p.p95-18)*4+(60-p.avg)*3:1e6}
 async function fix(label,old,art=null){
  const [keys,scope,info]=groups[label],{test,r}=old
  const current=tree()
  const focus=label==='polish'?[['scene.js','art.js'],['equipment.js','scene.js'],['effect.js']][art.scores.indexOf(Math.min(...art.scores))]:scope
  const names=(label==='lighting'?focus.slice(0,1):focus).filter(n=>n in current)
  const code=names.map(n=>'\nFILE '+n+'\n'+current[n]).join('')
  memory.remember(current,meter().calls,'playtest')
  const proof=label==='lighting'?{visual:r.visual}:label==='motion'?{direction:r.direction,turned:r.turned,collision:r.collision}:r
  const evidence=info+'\n需处理 '+json(fail(old,keys))+'\n当前实测 '+json(proof).slice(0,2700)+'\n视觉 '+json(art)+'\n失败历史 '+json(history.filter(h=>h.label===label).slice(-2)).slice(-1800)
  const diag=await ask('diagnose:'+label,'你是HO2 Native验收员。以真实证据追踪代码和状态，提出可验证的最小修复，仅限当前故障。明确文件、根因和对应动作。180字以内。',evidence+code,260)
  if(!room())return
  const a=await ask('correct:'+label,'你是 HO2 Native 工程师。遵守现有接口与功能。禁止删减玩法或效果、伪造状态和规避检查。只做最重要的修改，每次最多7条，每条精确匹配20到90个字符的唯一原串，保留上下文，已经失败的方案不能重复。仅输出严格JSON数组 [{"name":"文件名","find":"精确原文","replace":"新内容"}]。不解释。',evidence+'\n诊断 '+diag.content+code,Math.min(label==='load'||label==='polish'?2100:1450,25000-meter().tokens))
  const edits=editsFrom(a.content||'')
  const p=memory.propose(current,edits.map(e=>({function:{name:'edit_file',arguments:json(e)}})),names)
  const row={label,changes:p.changed,blocked:p.blocked,errors:edits.length?p.errors:['invalid edit array'],attempt:edits.map(e=>json(e).slice(0,160)),accepted:false}
  history.push(row)
  try{
   if(!p.edits.length)return
   const files=Object.fromEntries(p.edits.map(e=>[e.name,e.content]))
   let next={...current,...files}
   memory.remember(next,meter().calls,label)
   const valid=validate(next,label)
   if(!valid.ok){row.error=valid.error;return}
   const tmp=fs.mkdtempSync(join(logs,'candidate-')),work=join(tmp,'project')
   fs.cpSync(root,work,{recursive:true});await save(work,join(tmp,'tools.jsonl'),files)
   let after=await run(work,test,label)
   // Don't drop a newly exposed runtime failure when discarding a candidate.
   // Keep it isolated and ask for one secondary repair against the actual diff.
   if(after.issues.includes('runtime')&&room()&&test!=='combat'){
    const error=after.r.faults?.[0]||after.r.error
    row.runtime=error
    const glsl=/shader/i.test(error)
    const src=Object.entries(next).filter(([n,v])=>n.endsWith('.js')&&n!=='entry.js'&&(!glsl||/shader|glsl/i.test(v))).map(([n,v])=>'FILE '+n+'\n'+v).join('\n')
    const more=await ask('runtime:'+label,'集成测试在改动后首次触发了新错误。依据实际控制台和源码只修该异常，保留所有效果和功能。只输出最小编辑 JSON 数组 [{"name":"文件名","find":"唯一原串","replace":"替换内容"}]，不要解释。',String(error)+'\n'+src,730)
    const patch=memory.propose(next,editsFrom(more.content||'').map(e=>({function:{name:'edit_file',arguments:json(e)}})),Object.keys(next))
    row.repair=patch.changed
    row.repairErrors=patch.errors
    if(patch.edits.length){
     const fixes=Object.fromEntries(patch.edits.map(e=>[e.name,e.content]))
     next={...next,...fixes}
     if(validate(next,'runtime').ok){
      await save(work,join(tmp,'tools.jsonl'),fixes)
      Object.assign(files,fixes)
      after=await run(work,test,label+'-runtime')
     }
    }
   }
   row.after=after.issues
   const v=after.r
   row.proof=v.visual||v.perf||v.last
   if(after.issues.includes('runtime')||after.issues.some(k=>!old.issues.includes(k)))return
   if(test==='combat'&&r.win&&!v.win)return
   let review
   if(art){
    review=await vision(work,v)
    if(!review||review.scores.some((s,i)=>s<art.scores[i])||!review.scores.some((s,i)=>s>art.scores[i]))return
   }else if(fail(after,keys).length>=fail(old,keys).length){
    const progress=label==='load'&&cost(v.perf)<.72*cost(r.perf)||label==='lighting'&&v.visual?.length===2&&readable(v)>readable(r)+3||label==='victory'&&!r.win&&v.waves?.length>r.waves?.length
    if(!progress)return
   }
   await save(root,ops,files)
   if(stamp(root)!==stamp(work))throw Error('candidate mismatch')
   row.accepted=true
   return {after,review}
  }finally{log('attempt',row)}
 }
 let motion=await run(root,'drive','initial')
 let load=await run(root,'stress','initial')
 async function iterate(label,before,n=2){
  for(let i=0;i<n&&room()&&fail(before,groups[label][0]).length;i++){
   const result=await fix(label,before)
   if(result)before=result.after
  }
  return before
 }
 motion=await iterate('motion',motion)
 load=await iterate('device',load)
 load=await iterate('controls',load)
 if(room()){
  const visual=await run(root,'exposure','light')
  motion=await iterate('lighting',visual,3)
 }
 load=await iterate('load',load)
 let defense
 if(room()){
  defense=await run(root,'survival','idle')
  defense=await iterate('defense',defense,1)
 }
 let art=meter().tokens<25000&&meter().calls<35?await vision(root,{exposure:motion.r.visual,game:load.r}):null
 if(room()&&meter().ms<245000&&art&&Math.min(...art.scores)<4){
  const result=await fix('polish',art.scores.indexOf(Math.min(...art.scores))===0?motion:load,art)
  if(result)art=result.review
 }
 let combat=await run(root,'combat','campaign')
 if(combat.issues.length&&meter().ms<287000&&meter().tokens<24100&&meter().calls<32){
  const result=await fix(combat.issues.every(k=>k==='performance')?'load':'victory',combat)
  if(result){combat=result.after;art=null}
 }
 const checked=[]
 if(meter().ms<364000)checked.push(await run(root,'drive','final'))
 if(meter().ms<385000)checked.push(await run(root,'stress','final'))
 if(!art&&meter().ms<380000&&meter().tokens<25000&&meter().calls<35)art=await vision(root,combat.r)
 const failed=[...new Set([combat,...checked].flatMap(t=>t.issues))]
 if(!defense||defense.issues.length)failed.push('defense')
 if(checked.length<2)failed.push('incomplete')
 if(!art||Math.min(...art.scores)<3)failed.push('art')
 await io.invoke(root,ops,'test',{})
 const t=rows(ops).at(-1)
 let receipt
 if(!failed.length&&t.pass&&t.after===stamp(root)&&meter().ms<402000){
  const a=await io.invoke(root,ops,'deliver',{})
  if(!a.isError)receipt=JSON.parse(a.content[0].text).receipt
 }
 const issued=receipt&&receipt===stamp(root)
 const decision={action:issued?'deliver':'hold',why:issued?'verified campaign':json({failed,public:t.pass})}
 log('stop',{decision,art,used:meter()})
 journal(join(logs,'stream.jsonl'),{revision:stamp(root),result:decision.action,decision,receipt})
}
