import fs from 'node:fs'
import {join} from 'node:path'
import {localRequest} from '../harness.mjs'
import {permit} from './budget.mjs'
import {playtest} from './arena.mjs'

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
 const room=()=>{const m=meter();return m.ms<348000&&m.tokens<23500&&m.calls<32}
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
 const play=async(where,mode,label)=>{
  const revision=stamp(where),id=String(++seq).padStart(2,'0')+'-'+label
  const r=await playtest(io.open,where,join(logs,'arena',id),mode,signal)
  if(revision!==stamp(where))throw Error('changed during playtest')
  log('play',{id,candidate:revision,r})
  return r
 }
 async function vision(where,ledger,r){
  const preview=await io.invoke(where,ledger,'preview',{})
  const pic=preview.content[1]?.data
  if(!pic)return null
  const a=await ask('critique','你是独立技术美术。只依据真实截图评估场景曝光与明暗分离、工业环境层次和材质细节、瞄准目标与装备可读性。三项各打0至5整数分，4为满意。指出一个画面中可见、最值得优先改的具体问题及依据，禁止臆测。只输出JSON {"scores":[0,0,0],"issue":""}。',[{type:'text',text:prompt+'\n现场统计 '+json(r.visual)},{type:'image_url',image_url:{url:'data:image/jpeg;base64,'+pic}}],420)
  try{
   const v=JSON.parse(a.content.match(/\{[\s\S]*\}/)[0])
   if(v.scores.length!==3||!v.scores.every(x=>Number.isInteger(x)&&x>=0&&x<=5))return null
   log('vision',{candidate:stamp(where),v})
   return v
  }catch{return null}
 }
 async function attempt(label,r,keys,scope,critique=null){
  const current=tree(),names=scope.filter(n=>n in current)
  const code=names.map(n=>'\nFILE '+n+'\n'+current[n]).join('')
  memory.remember(current,meter().calls,'playtest')
  const info={direction:'W前S后A左D右，每键在自身期望方向的有符号位移米数应为正。',collision:'冲向实际实体掩体，玩家应接近并停在外侧，不能进入内部。',lighting:'实战画面亮度0-255。dark为低于16的比例，clipped高于240，readableCells为24区中可见区域数。保留光影对比，避免死黑或过曝。',wave:'真实瞄准并射击，必须能正常击败首波并取得分数，只进入下一波一次，且新敌人稳定存在。',polish:'根据评审改善实战画面，优先解决最弱项。'}
  const task='当前任务 '+keys.map(k=>info[k]).join(' ')+'\n现场证据 '+json(r)+'\n美术评审 '+json(critique)+'\n尝试记录 '+json(history.filter(h=>h.label===label).slice(-2)).slice(-2300)+code
  const a=await ask('correct:'+label,'你是 HO2 Native 游戏调试工程师。只根据当前任务和实测证据追踪每帧逻辑，找出负责的产品代码。立即用 edit_file 修复当前任务中的问题，一次可调用多次。替换尽可能短的唯一原串，逐字匹配空格。保留玩法、难度、特效和操作，禁止规避测试、伪造状态、改计分规则或删除功能。不要解释。',task,1500,true)
  const p=memory.propose(current,a.tool_calls||[],names)
  const row={label,changes:p.changed,errors:p.errors,blocked:p.blocked,accepted:false}
  history.push(row)
  try{
   if(!p.edits.length)return null
   const files=Object.fromEntries(p.edits.map(t=>[t.name,t.content]))
   const changed={...current,...files}
   memory.remember(changed,meter().calls,'candidate')
   const valid=validate(changed,label)
   if(!valid.ok){row.error=valid.error;return null}
   const tmp=fs.mkdtempSync(join(logs,'candidate-')),work=join(tmp,'project'),ledger=join(tmp,'tools.jsonl')
   fs.cpSync(root,work,{recursive:true})
   await save(work,ledger,files)
   const next=await play(work,'all',label)
   row.after=next.issues
   row.proof=label==='wave'?next.wave:label==='motion'?[next.direction,next.collision]:next.visual
   let review
   if(critique){
    if(!next.ok||!room())return null
    review=await vision(work,ledger,next)
    const sum=v=>v.scores.reduce((a,b)=>a+b,0)
    if(!review||sum(review)<=sum(critique)||review.scores.some((x,i)=>x<critique.scores[i]))return null
   }else if(!gain(r,next,keys))return null
   await save(root,ops,files)
   if(stamp(root)!==stamp(work))throw Error('candidate mismatch')
   row.accepted=true
   return {next,review}
  }finally{log('attempt',row)}
 }
 let r=await play(root,'all','initial')
 const groups=[
  ['wave',['wave'],['encounter.js','loop.js','effect.js']],
  ['motion',['direction','collision'],['control.js','scene.js']],
  ['lighting',['lighting'],['scene.js','art.js','loop.js']]
 ]
 for(const [label,keys,scope] of groups){
  for(let i=0;room()&&i<3&&fail(r,keys).length;i++){
   const change=await attempt(label,r,keys,scope)
   if(change)r=change.next
  }
 }
 let art=room()?await vision(root,ops,r):null
 if(r.ok&&art&&Math.min(...art.scores)<4&&room()){
  const change=await attempt('polish',r,['polish'],['scene.js','art.js','equipment.js','index.html'],art)
  if(change){r=change.next;art=change.review}
 }
 if(meter().ms<380000)r=await play(root,'all','final')
 await io.invoke(root,ops,'test',{})
 const t=rows(ops).at(-1)
 const allow=t.pass&&r.ok&&!!art&&stamp(root)===t.after
 let receipt
 if(allow){
  const response=await io.invoke(root,ops,'deliver',{})
  if(!response.isError)receipt=JSON.parse(response.content[0].text).receipt
 }
 const issued=!!receipt&&receipt===stamp(root)
 const decision={action:issued?'deliver':'hold',why:issued?'functional acceptance, bounded visual review':json({issues:r.issues,visualReview:!!art,public:t.pass})}
 log('stop',{decision,art,used:meter()})
 journal(join(logs,'stream.jsonl'),{revision:stamp(root),result:decision.action,decision,receipt})
}
