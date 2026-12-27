// HO2 Native vertical slice scheduler. Shared-state ES modules, verified before
// enabling optional work. Only the requesting agent sees the whole brief in phase 1.
import {join} from 'node:path'
import fs from 'node:fs'
import {localRequest} from '../harness.mjs'
import {account} from './budget.mjs'
import {link,bootstrap,wrap,checkpoint,clean} from './segments.mjs'
import {campaign,drive,stress,issues,gallery} from './five-probe.mjs'
import {editsFrom} from './field-lab.mjs'
import {setTimeout as wait} from 'node:timers/promises'
import {registry} from './game.mjs'
import {Trail} from './trail.mjs'
const pack=JSON.stringify
const brief=(role,content)=>({role,content})
const file=f=>fs.readFileSync(f,'utf8')
export function codeBlock(raw){
 const idx=raw.search(/^```(?:javascript|js|html|css)?\s*$/im)
 const s=idx<0?raw:raw.slice(idx).replace(/^```[^\n]*\n/,'').split(/^\s*```/m)[0]
 return clean(s.split(/^\s*--- [\w.-]+ ---/m)[0])
}
export function stitch(prefix,raw){
 let fragment=codeBlock(raw)
 if(!prefix)return fragment
 // Prefer longest exact suffix/prefix. Handle echoed headings and restarted fragments.
 const old=prefix.split('\n'),next=fragment.split('\n')
 for(let n=Math.min(old.length,next.length);n>0;n--){
  const x=old.slice(-n).join('\n').trim()
  if(x.length>6&&x===next.slice(0,n).join('\n').trim()){
   fragment=next.slice(n).join('\n');break
  }
 }
 if(fragment.length>70&&prefix.includes(fragment.slice(0,70))){
  const last=prefix.split('\n').filter(l=>l.trim().length>12).at(-1)
  if(last&&fragment.includes(last))fragment=fragment.slice(fragment.lastIndexOf(last)+last.length)
  else throw Error('restarted fragment')
 }
 if(!fragment.trim())throw Error('empty continuation')
 return prefix+'\n'+fragment
}
export async function run(opts){
 const {root,logs,ops,prompt,cfg,start,signal,io}=opts
 const {list,invoke,stamp,rows,journal}=io
 const lib=file(join(root,'lib/three.module.js'))
 const api=join(logs,'api.jsonl'),drafts=join(logs,'drafts')
 fs.mkdirSync(drafts,{recursive:true})
 const tree=()=>Object.fromEntries(list(root).map(f=>[f,file(join(root,f))]))
 const all=()=>Object.entries(tree()).filter(([f])=>f!=='entry.js').map(([n,s])=>'\nFILE '+n+'\n'+s).join('').slice(0,68000)
 const meter=()=>account(rows(api),start)
 const log=(event,details)=>journal(join(logs,'construction.jsonl'),{event,revision:stamp(root),...details})
 async function ask(label,role,task,want,policy={},extra={}){
  signal.throwIfAborted()
  const used=meter(),cap=Math.min(want,opts.limits.output-used.tokens)
  if(used.calls>=opts.limits.calls||cap<180||used.ms>opts.limits.ms-55000)throw Error('construction reserve')
  const grant={used,cap,timeout:90000}
  const answer=await localRequest(cfg,{messages:[brief('system',role),brief('user',task)],...extra,max_tokens:grant.cap},signal,grant.timeout)
  const actual=meter(),spent=actual.tokens-grant.used.tokens,stop=rows(api).at(-1).stop
  if(actual.calls!==grant.used.calls+1||spent>grant.cap)throw Error('usage discrepancy')
  journal(join(logs,'stream.jsonl'),{turn:actual.calls,stage:label,stop,...answer})
  journal(join(logs,'budget.jsonl'),{...grant,actual,spent,label,borrowed:Math.max(0,actual.tokens-Math.max(grant.used.tokens,24000))})
  return {...answer,stop,turn:actual.calls}
 }
 const validate=(data,label)=>{
  const status=link(data,lib)
  log('validation',{label,...status})
  return status
 }
 const save=async(where,ledger,data)=>{
  for(const [name,content] of Object.entries(data)){
   const r=await invoke(where,ledger,'write_file',{name,content})
   if(r.isError)throw Error(r.content[0].text)
  }
 }
 const memory=new Trail(),history=[],{contract,jobs}=opts.director,modules=jobs.map(j=>j[0])
 const branch=opts.branch
 if(stamp(branch)!==opts.expected)throw Error('invalid parent')
 await save(root,ops,Object.fromEntries(list(branch).map(n=>[n,file(join(branch,n))])))
 if(stamp(root)!==opts.expected)throw Error('checkout failed')
 const trial=async(where,ledger)=>{
  await invoke(where,ledger,'test',{})
  const t=rows(ledger).at(-1)
  const r={pass:t.pass,errors:t.report?.failures||t.out}
  log('playable',{candidate:stamp(where),...r})
  return r
 }
 const outcome={pass:false,errors:opts.failure}
 const report=(event,x)=>journal(join(logs,'decisions.jsonl'),{event,revision:stamp(root),...x})
 async function audit(where,id,includeVisual=true){
  const dir=join(logs,'arena',id)
  fs.mkdirSync(dir,{recursive:true})
  const results={},failed=[]
  for(const [k,fn] of Object.entries({stress,combat:campaign,drive})){
   signal.throwIfAborted()
   try{results[k]=await fn(io.open,where,join(dir,k),signal,44000)}
   catch(e){results[k]={error:e.message}}
   failed.push(...issues(k,results[k]))
   report('test',{id,label:k,issues:issues(k,results[k]),candidate:stamp(where),perf:results[k]?.perf})
  }
  if(includeVisual)try{await gallery(io.open,where,join(dir,'visual'),signal)}catch(e){failed.push('visual');results.imageError=e.message}
  const evidence={id,revision:stamp(where),issues:[...new Set(failed)],results,usage:meter()}
  fs.writeFileSync(join(dir,'input.json'),pack(evidence))
  return evidence
 }
 let review=outcome.pass?await audit(root,'first'):{issues:['runtime'],results:outcome,id:'integration',revision:stamp(root)}
 let approved=false
 for(let round=1;round<=6;round++){
  if(meter().ms>opts.limits.ms-70000)break
  const dir=join(logs,'director',String(round)),answer=join(dir,'answer.json')
  fs.mkdirSync(dir,{recursive:true})
  fs.writeFileSync(join(dir,'input.json'),JSON.stringify(review,null,2))
  if(round===1)fs.writeFileSync(answer,pack(opts.first))
  report('request',{round,id:review.id,issues:review.issues})
  const deadline=Math.min(start+opts.limits.ms-45000,Date.now()+125000)
  while(!fs.existsSync(answer)&&Date.now()<deadline)await wait(700,undefined,{signal})
  if(!fs.existsSync(answer)){report('timeout',{round});break}
  const response=JSON.parse(file(answer))
  if(response.revision!==review.revision||response.revision!==stamp(root)||pack(response).length>3800)throw Error('invalid review')
  report('feedback',{round,action:response.action})
  if(response.action==='approve'){approved=true;break}
  if(response.action!=='repair'||round===6)break
  const current=tree(),candidate={...current}
  memory.remember(current,round+10,'quality')
  for(const [name,goal] of response.jobs.slice(0,5)){
   if(!modules.includes(name)&&name!=='index.html')throw Error('invalid scope')
   for(let attempt=0;attempt<2;attempt++){
    if(meter().tokens>opts.limits.output-480||meter().ms>opts.limits.ms-105000||meter().calls>=opts.limits.calls)break
    const task=contract+'\n文件 '+name+'\n'+candidate[name]+'\n旗舰评审要求 '+goal+'\n'+(attempt?'上一轮没有可用编辑，换一个精确的短匹配。'+pack(history.at(-1)).slice(-450):'')
    const a=await ask('correct:'+name,'你是HO2本地工程师。只返回JSON数组，每个对象三个字符串字段 name 文件名，find 原文件中唯一精确子串，replace 替换后的子串。可以只替换一小段，允许多个不重叠编辑，换行正确转义。禁止改其他文件、删功能或改测试。',task,1650)
    const calls=editsFrom(a.content||'').map(e=>({function:{name:'edit_file',arguments:pack(e)}}))
    const p=memory.propose(candidate,calls,[name]),next={...candidate}
    for(const item of p.edits)next[item.name]=item.content
    const check=validate(next,'correct:'+name)
    const ok=check.ok&&p.edits.length>0&&!p.errors.length
    history.push({name,ok,errors:p.errors,blocked:p.blocked,syntax:check.error})
    report('edit',history.at(-1))
    if(ok){Object.assign(candidate,next);break}
   }
  }
  const changed=Object.fromEntries(Object.entries(candidate).filter(([n,v])=>current[n]!==v))
  if(!Object.keys(changed).length){report('plateau',{round});continue}
  const sandbox=fs.mkdtempSync(join(logs,'candidate-')),work=join(sandbox,'project'),ledger=join(sandbox,'tools.jsonl')
  fs.cpSync(root,work,{recursive:true})
  await save(work,ledger,changed)
  if(meter().ms>opts.limits.ms-85000)break
  const test=await trial(work,ledger)
  const next=test.pass?await audit(work,'pass'+round):null
  const accepted=review.issues.includes("runtime")||!!next&&!next.issues.some(k=>!review.issues.includes(k)&&!['performance','visual'].includes(k)&&!review.issues.includes('runtime'))
  report('candidate',{round,accepted,issues:next?.issues,files:Object.keys(changed),errors:test.errors})
  if(accepted){await save(root,ops,changed);review=next||{id:'integration',issues:['runtime'],revision:stamp(root),results:test}}
  else review={...review,rejected:next||test}
 }
 await invoke(root,ops,'test',{})
 const t=rows(ops).at(-1)
 let receipt
 if(approved&&!review.issues.length&&t.pass&&t.after===stamp(root)&&review.revision===stamp(root)){
  const a=await invoke(root,ops,'deliver',{})
  if(!a.isError)receipt=JSON.parse(a.content[0].text).receipt
 }
 const decision={action:receipt===stamp(root)?'deliver':'hold',why:pack({approved,issues:review.issues,public:t.pass})}
 report('stop',{decision,used:meter()})
 journal(join(logs,'stream.jsonl'),{revision:stamp(root),result:decision.action,decision,receipt})
}
