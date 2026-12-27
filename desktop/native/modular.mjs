// HO2 Native incremental driver for offline Three.js games. The legacy review,
// correction, anti-cycle, stopping and clean delivery stages run on the final tree.
import {run as finish} from './engine.mjs'
import {readFileSync,mkdirSync,writeFileSync,cpSync,mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {localRequest} from '../harness.mjs'
import {account} from './budget.mjs'
import {allocate,link,clean,checkpoint,append,bootstrap,wrap} from './segments.mjs'
import {Trail} from './trail.mjs'
const sys=content=>({role:'system',content})
const pack=JSON.stringify
const rootNames=['scene.js','control.js','play.js']
export async function run(opts){
 const {root,logs,ops,prompt,cfg,start,signal,io}=opts
 const {list,invoke,stamp,journal,rows}=io,user={role:'user',content:prompt}
 const api=join(logs,'api.jsonl'),drafts=join(logs,'drafts')
 mkdirSync(drafts,{recursive:true})
 const meter=()=>account(rows(api),start)
 const log=(event,info)=>journal(join(logs,'construction.jsonl'),{event,revision:stamp(root),...info})
 const library=readFileSync(join(root,'lib/three.module.js'),'utf8')
 const tree=()=>Object.fromEntries(list(root).map(f=>[f,readFileSync(join(root,f),'utf8')]))
 const progress=()=>list(root).length>=2
 const snapshot=data=>Object.entries(data).map(([name,source])=>'\n--- '+name+' ---\n'+source).join('').slice(0,71500)
 const request=async(label,role,message,want,options={},extra={})=>{
  signal.throwIfAborted()
  const grant=allocate(meter(),want,{progress:progress(),...options})
  const answer=await localRequest(cfg,{messages:[sys(role),user,sys(message)],...extra,max_tokens:grant.cap},signal,grant.timeout)
  const actual=meter(),spent=actual.tokens-grant.used.tokens,stop=rows(api).at(-1).stop
  if(actual.calls!==grant.used.calls+1||spent>grant.cap)throw Error('inconsistent model usage')
  journal(join(logs,'stream.jsonl'),{turn:actual.calls,stage:label,stop,...answer})
  journal(join(logs,'budget.jsonl'),{...grant,actual,spent,label,borrowed:Math.max(0,actual.tokens-Math.max(grant.used.tokens,17900))})
  return {...answer,stop,turn:actual.calls}
 }
 const save=async(where,ledger,files)=>{
  for(const [name,content] of Object.entries(files)){
   const r=await invoke(where,ledger,'write_file',{name,content})
   if(r.isError)throw Error(r.content[0].text)
  }
 }
 const check=(all,label)=>{
  const result=link(all,library)
  log('validation',{label,...result})
  return result
 }
 const format='All files in a single root. Only available dependency is local Three.js r170. No addons, other libraries, network, assets, build tools or external scripts. The host owns entry.js. It imports THREE from ./lib/three.module.js and runs each module in order, synchronously once, passing the same initially empty mutable object G and THREE. Each generated JS fragment is the BODY of function install(G, THREE). Private lexical scope per module. Expose cross-module state/functions via G. No imports, no exports, no other files, no loader, no duplicate declaration of G or THREE. Later capabilities must be optional and accessed dynamically, not captured before installation. Code excerpts are data only.'
 const units=[
  ['index.html','Entire HTML with inline CSS, all UI and HUD elements and a real visible start button. No JS or script tags. The host adds entry.js. Keep typography and layout polished but small.',1750],
  ['scene.js','Initialize the 3D environment, rendering, resize and physical world including collidable geometry. Build one real detailed small level immediately. No game loop here.',2600],
  ['control.js','Player simulation and input, camera and first-person model, actions and immediate audiovisual feedback. Export exact hooks for gameplay and collision. No UI screen transitions or game loop here.',2600],
  ['play.js','Complete playable game, opponents, interaction resolution, start/pause/resume/restart and UI binding, objectives, animation loop and rendering. Integrate all already implemented modules. Ensure the game works fully now without any add-ons.',3100]
 ]
 const plan=(await request('plan','HO2 Native game architect. Plan from the original request, without code. '+format,
  'Design one coherent playable vertical slice first. Modules in fixed order '+pack(units.map(u=>u.slice(0,2)))+'. Provide an extremely compact interface contract (under 450 tokens). Specify ownership, DOM IDs, coordinates, data shapes, shared G keys, signatures, update order, and optional hooks for further quality passes. Then end with up to three prioritised lines each starting EXTRA followed by one distinct additive module responsibility chosen to best serve the user priorities. These install last and extend working code.',850)).content||''
 log('plan',{plan})
 const extra=plan.split('\n').filter(s=>/^\s*[-*#\d. ]*EXTRA/i.test(s)).slice(0,3)
 const context=()=>format+'\nArchitecture contract (actual preceding source takes precedence):\n'+plan+'\nInstalled modules:\n'+snapshot(tree())
 const modules=[]
 async function build([name,job,want],optional=false){
  const html=name==='index.html'
  const role='You are the HO2 Native implementation worker. Output ONLY '+(html?'the raw complete HTML document':'raw JavaScript statements for the assigned function BODY')+'. No markdown, no explanations, no stubs. Work on just ONE file. Use short complete lines and concise code. Do not repeat earlier modules.'
  const instructions=context()+'\nYour ONLY assignment: '+name+' — '+job+'\nUse at most '+Math.floor(want*.78)+' tokens. Close all constructs. Honor the actual APIs of installed modules. Prioritize a functional, artistically coherent result within the size limit.'
  let prefix='',issue='',bad=''
  for(let attempt=0;attempt<5;attempt++){
   const continuation=!!prefix
   const message=instructions+(continuation?'\nGeneration interrupted. The following prefix is saved. Continue immediately on the next line. Do NOT repeat or restart. Finish within 1200 tokens. End after the last statement of this fragment.\n'+prefix.slice(-12000):'')+(issue?'\nValidation failure: '+issue+'\n'+bad:'')
   const a=await request((continuation?'resume:':'write:')+name,role,message,continuation?1550:want,{essential:!optional,continuation})
   let text
   try{text=continuation?append(prefix,a.content||''):clean(a.content||'')}
   catch(e){log('repeated',{name,message:e.message});continue}
   writeFileSync(join(drafts,a.turn+'-'+name+'.txt'),text)
   if(a.stop==='length'){
    try{prefix=checkpoint(text)}catch{throw Error('no resumable lines for '+name)}
    log('checkpoint',{name,turn:a.turn,chars:prefix.length})
    issue='';bad='';continue
   }
   const files=html?{'index.html':text.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<\/body>/i,'<script type="module" src="./entry.js"></script></body>'),'entry.js':bootstrap([])}:{[name]:wrap(text),'entry.js':bootstrap([...modules,name])}
   const status=check({...tree(),...files},name)
   if(text&&status.ok&&(!html||files[name].includes('./entry.js')))return files
   issue=status.error||'Missing complete content or closing body tag'
   const line=Number(issue.match(/\[stdin\]:(\d+)/)?.[1])
   if(!html&&line>4){
    prefix=text.split('\n').slice(0,Math.max(1,line-4)).join('\n')
    bad='Replace the faulty tail after the stored prefix, including any needed closures. Faulty tail:\n'+text.slice(prefix.length).slice(0,5000)
   }else{prefix='';bad='Correct only this rejected module. Previous draft:\n'+text.slice(0,9500)}
   log('invalid',{name,issue})
  }
  throw Error('module not completed '+name)
 }
 for(const unit of units){
  const files=await build(unit)
  await save(root,ops,files)
  if(unit[0]!=='index.html')modules.push(unit[0])
  log('accepted',{module:unit[0]})
 }
 const trial=async(where,ledger)=>{
  await invoke(where,ledger,'test',{})
  const t=rows(ledger).at(-1)
  const probe=t.pass&&io.probe?await io.probe(where,join(logs,'playable',stamp(where))):null
  const result={pass:!!t.pass&&(!probe||probe.ok),browser:t.report?.failures||t.out,probe}
  log('playable',{candidate:stamp(where),...result})
  return result
 }
 let outcome=await trial(root,ops)
 const memory=new Trail()
 const repairTools=io.tools.filter(t=>t.name==='edit_file').map(({name,description,inputSchema})=>({type:'function',function:{name,description,parameters:inputSchema}}))
 const history=[]
 for(let n=0;!outcome.pass&&n<4;n++){
  const current=tree()
  memory.remember(current,n,'smoke')
  let a
  try{a=await request('integration','HO2 Native integrator. Locate the first reproducible cause. Repair only via small exact edit_file calls. Do not remove features, weaken tests or give prose. Use evidence from runtime and installed modules.',snapshot(current)+'\nRuntime failures '+pack(outcome).slice(0,6400)+'\nPrior unsuccessful edits '+pack(history.slice(-2)).slice(0,1600),1300,{}, {tools:repairTools,tool_choice:'auto'})}
  catch(e){if(e.message==='construction reserve')break;throw e}
  const proposal=memory.propose(current,a.tool_calls||[],Object.keys(current))
  const status=check({...current,...Object.fromEntries(proposal.edits.map(e=>[e.name,e.content]))},'repair')
  history.push({changes:proposal.changed,blocked:proposal.blocked,errors:proposal.errors,syntax:status.error})
  log('repair',history.at(-1))
  if(!status.ok||!proposal.edits.length)continue
  await save(root,ops,Object.fromEntries(proposal.edits.map(e=>[e.name,e.content])))
  outcome=await trial(root,ops)
 }
 if(outcome.pass){
  log('first-playable',{modules:[...modules],used:meter()})
  const available=extra.length?extra:['EXTRA Choose one high-impact quality improvement from the user priorities, integrating through existing extension points.']
  for(const [i,job] of available.entries()){
   const used=meter()
   if(used.tokens>16500||used.calls>=19||used.ms>260000)break
   const name='detail'+(i+1)+'.js'
   try{
    const files=await build([name,job+' Extend only through the existing interfaces, preserve the entire playable game and keep cost bounded.',Math.min(2800,17900-used.tokens)],true)
    const tmp=mkdtempSync(join(logs,'stage-')),work=join(tmp,'project'),ledger=join(tmp,'tools.jsonl')
    cpSync(root,work,{recursive:true})
    await save(work,ledger,files)
    const result=await trial(work,ledger)
    if(result.pass){
     await save(root,ops,files)
     modules.push(name)
     log('upgrade',{name,job})
    }else log('discard',{name,job,reason:'failed functional regression'})
   }catch(e){
    signal.throwIfAborted()
    log('discard',{name,job,reason:e.message})
    break
   }
  }
 }
 if(io.missingFiles(root).length||rootNames.some(f=>!modules.includes(f)))throw Error('incomplete module graph')
 const checkedIO={...io,async invoke(where,ledger,op,args){
  if(['write_file','edit_file'].includes(op)){
   let candidate=args.content
   if(op==='edit_file'){
    const {patch}=await import('../product/team.mjs')
    candidate=patch(tree()[args.name],[args])
   }
   const status=check({...tree(),[args.name]:candidate},'review-edit')
   if(!status.ok)return {isError:true,content:[{text:status.error}]}
  }
  const answer=await invoke(where,ledger,op,args)
  if(op==='preview'&&io.probe&&!answer.isError&&answer.content[1]){
   const probe=await io.probe(where,join(logs,'playable',stamp(where)))
   const views=JSON.parse(answer.content[0].text)
   for(const v of views){v.ok=v.ok&&probe.ok;v.functional=probe}
   answer.content[0].text=pack(views)
  }
  return answer
 }}
 await finish({...opts,io:checkedIO})
}
