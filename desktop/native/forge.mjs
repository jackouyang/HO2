// HO2 Forge: builds and repairs multi-module browser projects with a local model.
// A run has one shared output and time allowance. Quality control uses evidence:
// every module must really run, every repair must not make the measured result worse,
// and a round without progress changes strategy or stops with a complete handoff.
import fs from 'node:fs'
import {Allowance,Limit} from './forge-control.mjs'
import {join} from 'node:path'
import {link,clean} from './segments.mjs'
import {codeBlock} from './hybrid.mjs'
import {observe,session,hostIssues,validChecks} from './observe.mjs'

const files=root=>Object.fromEntries(fs.readdirSync(root).filter(f=>/\.(?:js|html|css)$/.test(f)).map(f=>[f,fs.readFileSync(join(root,f),'utf8')]))
const lib=root=>fs.readFileSync(join(root,'lib/three.module.js'),'utf8')
export const tree=files
export const modulePattern=/^[a-z0-9]\w{0,40}\.js$/i

/* ---------- model ---------- */
// A local model can fall into repeating itself until the token limit.
export function looping(text){
 if(text.length<9000)return false
 const tail=text.slice(-12000),unit=tail.slice(-160)
 return new Set(unit.replace(/\s/g,'')).size>5&&tail.split(unit).length>=9
}
export class Model{
 constructor({port=8080,model,signal,log=()=>{},maxTokens=64000,images=true,budget=new Allowance(),audit}){
  Object.assign(this,{port,model,signal,log,maxTokens,images,budget,audit})
  this.usage={calls:0,input:0,output:0,ms:0}
 }
 async once(stage,messages,{think=true,max=this.maxTokens,temperature=0}={}){
  this.signal?.throwIfAborted()
  if(!this.images&&messages.some(m=>Array.isArray(m.content)&&m.content.some(x=>x.type==='image_url')))throw Error('当前模型未启用图片输入')
  const started=Date.now(),idle=new AbortController(),u=this.usage
  if(this.budget.time<60000)throw new Limit('保留封版时间')
  max=this.budget.grant(Math.min(this.maxTokens,max))
  const cutoff=setTimeout(()=>idle.abort(new Limit('保留封版时间')),this.budget.time-45000)
  let usage={},text='',finish='',actual='',complete=false
  u.calls++
  let timer
  const beat=ms=>{clearTimeout(timer);timer=setTimeout(()=>idle.abort(Error('模型长时间没有输出')),ms)}
  beat(600000)
  try{
   this.audit?.({stage,request:u.calls,max,think,temperature,messages})
   const r=await fetch('http://127.0.0.1:'+this.port+'/v1/chat/completions',{method:'POST',redirect:'error',headers:{'content-type':'application/json'},signal:AbortSignal.any([idle.signal,...(this.signal?[this.signal]:[])]),
    body:JSON.stringify({model:this.model,temperature,max_tokens:max,stream:true,stream_options:{include_usage:true},chat_template_kwargs:{enable_thinking:think},messages})})
   if(!r.ok)throw Error('模型服务 HTTP '+r.status+' '+(await r.text()).slice(0,240))
   let seen='',checked=0,rest=''
   const decoder=new TextDecoder()
   for await(const part of r.body){
    beat(120000)
    rest+=decoder.decode(part,{stream:true})
    const lines=rest.split('\n');rest=lines.pop()
    for(const line of lines){
     if(!line.startsWith('data:')||line.slice(5).trim()==='[DONE]')continue
     const j=JSON.parse(line.slice(5)),c=j.choices?.[0]
     if(j.model)actual=j.model
     if(j.error)throw Error('模型服务 '+JSON.stringify(j.error).slice(0,240))
     if(j.usage)usage=j.usage
     text+=c?.delta?.content||'';seen=(seen+(c?.delta?.reasoning_content||'')+(c?.delta?.content||'')).slice(-24000);checked++;finish=c?.finish_reason||finish
    }
    if(checked>400){checked=0;if(looping(seen)){finish='loop';break}}
   }
   complete=!!finish&&finish!=='loop'
   if(actual&&actual!==this.model)throw Error('模型响应与所选模型不符 '+actual)
   if(!finish)throw Error('模型流中断')
   return {text:text.replace(/^\s*<think>[\s\S]*?<\/think>\s*/i,''),finish}
  }catch(e){if(idle.signal.aborted)throw idle.signal.reason;throw e}
  finally{
   clearTimeout(timer);clearTimeout(cutoff)
   const ms=Date.now()-started
   const output=complete?usage.completion_tokens:undefined
   this.budget.settle(output)
   u.input+=usage.prompt_tokens||0;u.output+=output||0;u.ms+=ms
   u.charged=this.budget.spent;u.unknown=this.budget.unknown
   this.log({event:'model',stage,actual,max,ms,input:usage.prompt_tokens,output,finish,charged:u.charged})
   this.audit?.({stage,response:u.calls,actual,output,finish,text:text.replace(/^\s*<think>[\s\S]*?<\/think>\s*/i,'')})
  }
 }
 async ask(stage,user,{system='',images=[],...options}={}){
  const content=images.length?[...images.flatMap(({label,file})=>[{type:'text',text:label},{type:'image_url',image_url:{url:'data:image/jpeg;base64,'+fs.readFileSync(file).toString('base64')}}]),{type:'text',text:user}]:user
  const messages=[...(system?[{role:'system',content:system}]:[]),{role:'user',content}]
  let r=await this.once(stage,messages,options)
  // Reasoning can use the whole allowance. Ask again without it instead of accepting nothing.
  if(!r.text.trim())r=await this.once(stage+':direct',messages,{...options,think:false})
  if(r.finish==='loop')r=await this.once(stage+':retry',messages,{...options,temperature:.6})
  if(r.finish==='loop')throw Error(stage+' 反复重复自己')
  let text=r.text
  for(let i=0;r.finish==='length'&&i<3;i++){
   r=await this.once(stage+':continue',[...messages,{role:'assistant',content:text},{role:'user',content:'输出在中途被截断。从最后一个字符之后直接继续，不要重复，不要解释，不要重新开始代码块。'}],{...options,think:false})
   text+=r.text.replace(/^```\w*\r?\n/,'')
  }
  if(!text.trim())throw Error(stage+' 没有返回内容')
  return text
 }
 async json(stage,user,ok,options={}){
  let note=''
  for(let i=0;i<3;i++){
   const raw=await this.ask(stage,user+note,i?{...options,temperature:.3*i}:options)
   try{const v=parse(raw);if(!ok||ok(v))return v;throw Error('结构不符合要求')}
   catch(e){this.log({event:'invalid',stage,why:e.message.slice(0,200),raw:raw.slice(0,1500)});note='\n\n上一次输出无法使用：'+e.message.slice(0,200)+'。只输出合法 JSON。'}
  }
  throw Error(stage+' 三次都没有给出可用的 JSON')
 }
}
export function parse(raw){
 const s=raw.includes('```')?codeBlock(raw.replace(/```json/gi,'```js')):raw
 const a=s.search(/[[{]/),b=Math.max(s.lastIndexOf(']'),s.lastIndexOf('}'))
 if(a<0||b<a)throw Error('没有找到 JSON')
 return JSON.parse(s.slice(a,b+1))
}

/* ---------- assembly ---------- */
// A module is the body of install(G, THREE). Models often return a complete function anyway;
// wrapping that blindly produces a function that is declared and never called.
export function wrapModule(raw){
 let s=clean(raw).replace(/^\s*import\s+\*\s+as\s+THREE\s+from\s+['"][^'"]+['"];?[ \t]*$/gm,'')
 if(/^\s*export\s+default\s+function\s+install\s*\(\s*G\s*,\s*THREE\s*\)\s*\{/.test(s)&&!/\bfunction\s+install\b/.test(s.replace(/function\s+install/,'')))return s.trim()+'\n'
 s=s.replace(/^\s*export\s+default\s+(?=(?:async\s+)?function\s+install\b)/m,'').replace(/^\s*export\s+default\s+install\s*;?\s*$/m,'')
 const declared=/^(?:async\s+)?function\s+install\s*\(|^(?:const|let|var)\s+install\s*=/m.test(s)
 const called=/(?<!function\s)(?<![.\w])install\s*(?:\(|\.call)/.test(s)
 return 'export default function install(G, THREE){\n'+s.trim()+(declared&&!called?'\nreturn install(G, THREE)':'')+'\n}\n'
}
export function entrySource(names){
 if(!names.every(n=>modulePattern.test(n)))throw Error('模块文件名无效')
 return ["import * as THREE from './lib/three.module.js'",...names.map((n,i)=>`import part${i} from './${n}'`),'export const G = {}','globalThis.__ho2app = {G, THREE}',
  'function mount(part, name) {','  try {','    part(G, THREE)','    if (!Object.hasOwn(G, "install")) return','    const fn = G.install','    delete G.install','    if (typeof fn !== "function") throw Error("Invalid plugin registration")','    fn.length >= 2 ? fn.call(G, G, THREE) : fn.call(G, THREE)','  } catch (e) { e.message = "[install " + name + "] " + e.message; throw e }','}',...names.map((n,i)=>`mount(part${i}, '${n}')`)].join('\n')+'\n'
}
export const installed=src=>[...String(src).matchAll(/^import part\d+ from '\.\/([\w.-]+\.js)'/gm)].map(m=>m[1])
export function htmlSource(raw){
 const s=clean(raw).replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,'')
 if(!/<body\b/i.test(s)||!/<\/body>/i.test(s))throw Error('HTML 不完整')
 return s.replace(/<\/body>/i,'<script type="module" src="./entry.js"></script>\n</body>')
}
// One file that opens by double click: ES modules cannot load over file://.
export function single(root,credit=''){
 const f=files(root),names=installed(f['entry.js'])
 let body='import * as THREE from "three";\nconst G={};globalThis.__ho2app={G,THREE};\n'
 for(const [i,n] of names.entries())body+=`const part${i}=(()=>{\n${f[n].replace(/^export default function install/m,'return function install')}\n})();\n`
 body+=f['entry.js'].slice(f['entry.js'].indexOf('function mount('))
 if(!f['entry.js'].includes('function mount('))throw Error('入口格式过旧，请重新生成 entry.js')
 body=body.replace(/<\/(script)/gi,'<\\/$1')
 const map=JSON.stringify({imports:{three:'data:text/javascript;base64,'+Buffer.from(lib(root)).toString('base64')}})
 const html=f['index.html'].replace(/<script\b[^>]*src=["']\.\/entry\.js["'][^>]*>\s*<\/script>/i,()=>`<script type="importmap">${map}</script>\n<script type="module">\n${body}\n</script>\n${credit?'<template>'+credit.replace(/</g,'&lt;')+'</template>\n':''}`)
 return html
}

/* ---------- small edits ---------- */
export const editFormat='修改格式（可以有多块，文件名必须准确）：\n=== 文件名.js\n<<<<<<< SEARCH\n原文中连续且唯一的若干行，逐字复制\n=======\n替换后的内容\n>>>>>>> REPLACE\n每块尽量小，只包住需要改的行。不要输出整个文件，不要使用省略号。'
export function readEdits(raw){
 const out=[]
 let file=''
 const lines=raw.replace(/\r/g,'').split('\n')
 for(let i=0;i<lines.length;i++){
  const head=lines[i].match(/^\s*(?:={3}|-{3}|#{2,4})\s*[`*]*([\w.-]+\.(?:js|html|css))[`*]*\s*(?:={3}|-{3})?\s*$/)
  if(head){file=head[1];continue}
  if(!/^<{5,}\s*SEARCH/.test(lines[i]))continue
  const find=[],put=[];let side=find
  for(i++;i<lines.length&&!/^>{5,}\s*REPLACE/.test(lines[i]);i++){if(side===find&&/^={7}\s*$/.test(lines[i])){side=put;continue}side.push(lines[i])}
  if(i>=lines.length)break
  if(file&&side===put)out.push({file,find:find.join('\n'),replace:put.join('\n')})
 }
 return out
}
export function applyEdits(sources,edits,frozen=['entry.js']){
 const next={...sources},errors=[],touched=new Set()
 for(const {file,find,replace} of edits){
  const src=next[file]
  if(src===undefined||frozen.includes(file)){errors.push(file+' 不可修改或不存在');continue}
  if(!find.trim()){errors.push(file+' 缺少定位内容');continue}
  const n=src.split(find).length-1
  if(n===1){next[file]=src.replace(find,()=>replace);touched.add(file);continue}
  // Tolerate indentation differences, never ambiguity.
  const a=src.split('\n'),b=find.replace(/^\n+|\n+$/g,'').split('\n'),hits=[]
  if(!n)for(let i=0;i+b.length<=a.length;i++)if(b.every((x,k)=>x.trim()===a[i+k].trim()))hits.push(i)
  if(hits.length!==1){errors.push(file+' 片段匹配 '+(n||hits.length)+' 次：'+find.trim().slice(0,90));continue}
  a.splice(hits[0],b.length,...replace.split('\n'));next[file]=a.join('\n');touched.add(file)
 }
 return {next,errors,touched:[...touched]}
}

/* ---------- evidence ---------- */
export function gather(r,interactive=true){
 const list=[],add=(weight,key,text)=>list.push({weight,key,text})
 for(const t of hostIssues(r,interactive))add(/无法操作|没有持续渲染/.test(t)?30:/按钮无效/.test(t)?20:/装备不在/.test(t)?10:5,'host:'+t.slice(0,9),t)
 for(const c of r.checks||[])if(!c.ok)add(Math.round(80*(c.fails||1)/(c.runs||1))/10,'check:'+c.name,'玩法检查失败「'+c.name+'」'+(c.runs>1?'（'+c.runs+' 局中失败 '+c.fails+' 局）':'')+(c.error?' 执行出错 '+c.error:' 实际 '+JSON.stringify(c.actual))+(c.values===undefined?'':' 现场 '+String(c.values)))
 for(const e of r.errors||[]){
  const weight=e.kind==='uncaught'?8:e.kind==='swallowed'?3:e.kind==='resource'?6:4
  add(weight,e.kind+':'+e.text.slice(0,70)+e.at,{uncaught:'未捕获异常',swallowed:'被 catch 吞掉的异常',console:'控制台错误',resource:'资源'}[e.kind]+' ×'+e.count+' '+e.at+' '+e.text)
 }
 for(const [name,c] of Object.entries(r.coverage||{}))if(name!=='entry.js'&&c.ran<.05)add(10,'idle:'+name,name+' 基本没有执行，只跑到 '+Math.round(c.ran*100)+'%，未运行的函数 '+c.idle.join('、'))
 return list
}
export const cost=issues=>issues.reduce((n,x)=>n+x.weight,0)
// Pool the rounds of two measurements of the same build.
export function pool(a,b,interactive=true){
 const checks=a.r.checks.map(c=>{
  const d=b.r.checks.find(x=>x.name===c.name);if(!d)return c
  const fails=(c.fails??+!c.ok)+(d.fails??+!d.ok),runs=(c.runs||1)+(d.runs||1)
  return {...(c.ok?d:c),ok:!fails,fails,runs}
 }),r={...a.r,checks},issues=gather(r,interactive)
 return {...a,r,issues,cost:cost(issues)}
}
const compact=r=>JSON.stringify({开始按钮:r.start,画面:r.screen&&{...r.screen,objects:r.screen.objects?.filter(o=>o.where==='相机子物体'||o.change>.05).slice(0,24)},速度:r.speed&&{p50:r.speed.p50,p95:r.speed.p95,drawn:r.speed.drawn,屏幕文字:r.speed.text},未执行的函数:Object.fromEntries(Object.entries(r.coverage||{}).map(([k,v])=>[k,Math.round(v.ran*100)+'% '+v.idle.join('、')]))})

/* ---------- engine ---------- */
const engineer='You are a senior Three.js / WebGL2 / Web Audio engineer and technical artist. '
const host='宿主规则：离线 Three.js r170 WebGL2，只有核心库 THREE，没有 examples 插件。每个 .js 文件是 install(G, THREE) 的函数体，由宿主按顺序调用一次，不要写外层函数、import、export、script 标签，也不用外部资源。局部变量私有，跨模块只通过共享对象 G 通信。G.scene、G.camera、G.renderer 必须存在，自定义管线的入口是 G.render()。第一人称装备挂在 G.camera 下。index.html 只含结构和内联 CSS，不含 script，canvas 由渲染模块追加。最后一个模块负责唯一的主循环，不得用空 catch 掩盖错误。'
const checkRules='检查用 JSON 描述，宿主会在新打开的页面里点击开始，等待约 3 秒，此时已经在游戏中、开始界面已消失，检查里不要再点击开始按钮。然后按顺序在同一局里执行，因此前面的检查会影响后面的状态。格式 [{"name":"中文名称","steps":[["save","hp","G.state.hp"],["fire",300],["wait",500]],"expect":"G.state.hp<S.hp","show":"({hp:G.state.hp,old:S.hp})"}]。\n步骤：click 选择器；key 键名 毫秒；down/up 键名；mouse 水平像素 垂直像素（鼠标锁定时转动视角）；fire 毫秒（真实按住左键）；aim 毫秒（右键）；wait 毫秒，单步不超过 4000；save 名称 表达式；do 语句（只用于布置场面，例如把玩家移到目标前并转向目标，禁止直接改写被验证的结果，也禁止直接调用造成伤害的函数）；reload。键名用 KeyW、Space 这类浏览器代码。\nexpect 是返回 true/false 的 JavaScript 表达式，可用变量 G、THREE、S（save 的值）、H（H.sounds 累计播放的声音数）。show 返回失败时有助于定位的数值。'
export class Forge{
 constructor({root,dir,goal,contract='',model,note=()=>{},signal,interactive=true,credit=''}){
  Object.assign(this,{root,dir,goal,contract,model,note,signal,interactive,credit})
  this.shots=join(dir,'shots');fs.mkdirSync(this.shots,{recursive:true})
  this.failed=[];this.round=0
  // A stopped run may leave an edit that was never measured. Undo it.
  this.pending=join(dir,'pending.json')
  if(fs.existsSync(this.pending)){this.write(JSON.parse(fs.readFileSync(this.pending,'utf8')));fs.unlinkSync(this.pending)}
 }
 log(o){fs.appendFileSync(join(this.dir,'forge.jsonl'),JSON.stringify({at:new Date().toISOString(),...o})+'\n')}
 write(next){const old=files(this.root);for(const [n,s] of Object.entries(next))if(old[n]!==s)fs.writeFileSync(join(this.root,n),s)}
 sources(){
  const f=files(this.root);delete f['entry.js']
  return Object.entries(f).map(([n,s])=>'=== '+n+'\n'+s).join('\n')
 }
 async plan(){
  this.note('架构 · 编写接口契约与模块规格')
  const v=await this.model.json('architect',this.goal+'\n\n'+host+'\n\n你是架构师，另一名程序员会逐个实现模块，他能看到契约、已完成模块的源码和自己那一份规格。输出一个 JSON 对象（放在一个代码块里）：{"contract":"...","jobs":[["index.html","规格"],["xxx.js","规格"],...]}。contract 写清单位、坐标轴、场景布局、G 上每个字段与函数的精确签名、由谁创建、谁调用，以及每项玩法规则归哪一个模块独占。jobs 按安装顺序排列，规格写明部件、尺寸、颜色、材质、时序数值、边界情况和不可接受的结果。规格要具体详尽，不写代码。',
   v=>typeof v.contract==='string'&&Array.isArray(v.jobs)&&v.jobs.length>1&&v.jobs.length<=20&&v.jobs[0][0]==='index.html'&&v.jobs.slice(1).every(j=>modulePattern.test(j[0])&&j[0]!=='entry.js'&&typeof j[1]==='string')&&new Set(v.jobs.map(j=>j[0])).size===v.jobs.length,
   {system:'You are the lead architect and technical art director of a AAA studio. Think carefully about interfaces and visual quality.'})
  this.contract=v.contract;this.jobs=v.jobs
  fs.writeFileSync(join(this.dir,'contract.json'),JSON.stringify(v,null,1))
  return v
 }
 async mountCheck(name){
  return session(this.root,this.signal,async s=>{
   await s.p.goto('http://127.0.0.1:41593/index.html',{waitUntil:'load',timeout:20000});await s.wait(1500)
   const c=(await s.coverage())[name],bad=s.errors().filter(e=>e.kind!=='swallowed').map(e=>e.kind+' '+e.at+' '+e.text)
   if(!c)bad.push(name+' 没有被加载')
   else if(c.ran<.01)bad.push(name+' 已加载但代码没有执行')
   return bad
  },{deep:true,width:960,height:540})
 }
 async build({offset=0,moduleMax=24000}={}){
  const jobs=this.jobs,done=jobs.slice(1,offset).map(j=>j[0])
  if(!Number.isInteger(offset)||offset<0||offset>jobs.length)throw Error('invalid checkpoint')
  if(offset){
   const snapshot=files(this.root)
   if(!snapshot['index.html']||done.some(n=>!snapshot[n])||installed(snapshot['entry.js']).join('|')!==done.join('|'))throw Error('checkpoint module mismatch')
   if(!link(snapshot,lib(this.root)).ok)throw Error('invalid checkpoint sources')
  }
  for(const [index,[name,job]] of jobs.entries()){
   if(index<offset)continue
   this.note('编写 '+name+' · '+(index+1)+'/'+jobs.length)
   const base='模块顺序 '+jobs.map(j=>j[0]).join(' → ')+'\n契约\n'+this.contract+'\n\n已完成的文件\n'+(this.sources()||'（无）')+'\n\n'+(name==='index.html'?'现在只写 index.html。':host+'\n\n现在只写 '+name+'。')+'\n'+job+'\n\n接口以已完成的源码为准。输出一个代码块，包含完整文件。'
   let note='',ok=false,kept=null
   for(let i=0;i<4&&!ok;i++){
    const left=this.model.budget?.left??Infinity
    const remaining=jobs.length-index
    const share=Math.floor(left*.72/remaining)
    const raw=await this.model.ask('write:'+name,base+note,{max:Math.max(1024,Math.min(moduleMax,share)),system:engineer+'Follow the spec exactly and aim for the highest visual quality. Reply with one fenced code block containing the complete file.'})
    let problems=[]
    try{
     const src=name==='index.html'?htmlSource(codeBlock(raw)):wrapModule(codeBlock(raw))
     const list=name==='index.html'?done:[...done,name],next={...files(this.root),[name]:src,'entry.js':entrySource(list)}
     const t=link(next,lib(this.root))
     if(!t.ok)problems=[t.error]
     else{this.write(next);kept=next;problems=await this.mountCheck(name==='index.html'?'entry.js':name)}
    }catch(e){this.signal?.throwIfAborted();problems=[e.message]}
    ok=!problems.length
    this.log({event:'module',name,attempt:i,ok,problems:problems.slice(0,5)})
    if(!ok)note='\n\n上一次输出的问题：\n'+problems.slice(0,6).join('\n').slice(0,3500)+'\n修正后重新给出完整文件。'
   }
   // Mount errors can belong to an earlier module; the repair loop sees all files.
   if(!ok&&!kept)throw Error(name+' 四次都无法装配')
   if(name!=='index.html')done.push(name)
  }
 }
 async author(){
  this.note('验收 · 根据目标编写玩法检查')
  this.checks=await this.model.json('checks',this.goal+'\n\n契约\n'+this.contract+(this.jobs?'\n\n模块规格\n'+this.jobs.map(j=>j[0]+'：'+j[1]).join('\n'):'')+'\n\n实现\n'+this.sources()+'\n\n你是独立的测试工程师。根据目标（而不是根据现有实现的缺陷）写 8 到 14 项检查，覆盖玩家最先遇到的核心体验：开始后能移动和转视角；装备开火会消耗资源并发声；敌人真的出现并存活；敌人会靠近或攻击；玩家用真实开火能命中并击杀敌人；任务目标能被真实开火摧毁；补充资源；暂停与继续；失败与重新开始；胜利条件与规格完全一致，只满足其中一部分时不能提前胜利。规格与实现不一致时以规格为准。\n'+checkRules+'\n字段名必须来自实现或契约。只输出 JSON 数组。',validChecks,{system:'You are a meticulous game QA engineer.'})
  this.saveChecks()
 }
 saveChecks(){fs.writeFileSync(join(this.dir,'checks.json'),JSON.stringify(this.checks,null,1))}
 async look(tag){
  const r=await observe(this.root,{dir:this.shots,tag,checks:this.checks||[],signal:this.signal,interactive:this.interactive})
  const issues=gather(r,this.interactive)
  this.log({event:'observe',tag,cost:cost(issues),issues:issues.map(x=>x.text.slice(0,260)),checks:r.checks.map(c=>(c.ok?'✓':'×'+(c.fails||1)+'/'+(c.runs||1)+' ')+c.name),speed:r.speed&&[r.speed.p50,r.speed.p95],screen:r.screen&&{mean:r.screen.mean,dark:r.screen.dark,burnt:r.screen.burnt}})
  return {tag,r,issues,cost:cost(issues)}
 }
 // Apply a proposal, measure, keep it only when it is not worse.
 async attempt(tag,raw,best,judge){
  const before=files(this.root),edits=readEdits(raw),{next,errors,touched}=applyEdits(before,edits)
  const reject=why=>{this.failed.push(why.slice(0,500));this.log({event:'reject',tag,why:why.slice(0,500),errors});return null}
  if(!touched.length)return reject('没有可应用的修改 '+errors.join('；'))
  const t=link(next,lib(this.root))
  if(!t.ok)return reject('修改后无法解析 '+t.error)
  fs.writeFileSync(this.pending,JSON.stringify(before));this.write(next)
  const settle=()=>fs.rmSync(this.pending,{force:true})
  let now
  try{now=await this.look(tag)}catch(e){this.write(before);settle();throw e}
  const rate=c=>c?.ok?0:(c?.fails||1)/(c?.runs||1),lost=now.r.checks.filter(c=>rate(c)-rate(best.r.checks.find(b=>b.name===c.name))>.5).map(c=>c.name)
  // A lucky baseline must not veto a real fix: measure both again when the gap is within chance.
  if(!judge&&!lost.length&&now.cost>=best.cost&&now.cost-best.cost<=6&&now.r.checks.some(c=>c.fails&&c.fails<c.runs)){
   const again=await this.look(tag+'-2');now=pool(now,again,this.interactive)
   this.write(before)
   Object.assign(best,pool(best,await this.look(best.tag.slice(0,20)+'-2'),this.interactive))
   this.write(next)
   this.log({event:'retest',tag,best:best.cost,now:now.cost})
  }
  // A visual edit is judged by sight. It fails here only for a clear loss or a new hard fault,
  // because rare failures of a random fight say nothing about a material.
  const fresh=now.issues.filter(x=>!x.key.startsWith('check:')&&!best.issues.some(y=>y.key===x.key))
  const better=judge?!lost.length&&!fresh.length:now.cost<best.cost+.01&&!lost.length||now.cost<best.cost-6
  if(!better||judge&&!await judge(now)){
   this.write(before);settle()
   return reject('修改 '+touched.join('、')+' 后没有改善（'+best.cost+' → '+now.cost+(lost.length?'，丢失 '+lost.join('、'):'')+'），已回滚。新增问题 '+now.issues.filter(x=>!best.issues.some(y=>y.key===x.key)).map(x=>x.text.slice(0,160)).join('；'))
  }
  settle()
  this.log({event:'keep',tag,touched,from:best.cost,to:now.cost,errors})
  return now
 }
 async repair(best,{rounds=14,patience=5}={}){
  let stale=0,stuck=new Set()
  for(let i=0;i<rounds&&best.issues.length&&stale<patience;i++){
   this.signal?.throwIfAborted()
   // A step that cannot even run, twice, in every round, may be a broken check rather than a broken game.
   const dead=best.r.checks.filter(c=>c.error&&c.fails&&c.fails===c.runs),again=dead.filter(c=>stuck.has(c.name)&&!this.disputed?.has(c.name))
   stuck=new Set(dead.map(c=>c.name))
   if(again.length&&await this.recheck(again.map(c=>[c.name,'连续两轮所有对局里步骤本身都无法执行：'+c.error])))best=await this.look('recheck'+this.round)
   if(!best.issues.length)break
   const tag='fix'+(++this.round),sorted=[...best.issues].sort((a,b)=>b.weight-a.weight)
   // After a failed attempt look at one problem at a time, a different one each round.
   const focus=stale?[sorted[(stale-1)%sorted.length]]:sorted
   this.note('修复 '+tag+' · 剩余问题 '+best.issues.length+' 项')
   const user='源码\n'+this.sources()+'\n\n契约（与源码冲突时以能让玩法成立为准）\n'+this.contract.slice(0,24000)+(this.jobs?.length?'\n\n主循环规格\n'+this.jobs.at(-1)[1]:'')+'\n\n真实浏览器测得的问题'+(stale?'（本轮只处理这一项）':'')+'\n'+focus.map((x,k)=>(k+1)+'. '+x.text).join('\n').slice(0,14000)+'\n\n现场数据\n'+compact(best.r).slice(0,9000)+(this.checks?'\n\n检查脚本\n'+JSON.stringify(this.checks.filter(c=>focus.some(x=>x.key==='check:'+c.name))).slice(0,8000):'')+(this.failed.length?'\n\n此前被回滚的尝试，不要重复\n'+this.failed.slice(-4).join('\n'):'')+'\n\n先沿调用链找出每个问题的根因属于哪个文件，再修改。日志里的文件名可能只是打印错误的地方。不要删除功能，不要硬编码检查想要的结果，不要用 try/catch 掩盖错误。先用几句话说明根因，然后给出修改。如果某项检查脚本自己写错了（例如读取不存在的字段），单独写一行 CHECK_WRONG: 检查名称 | 理由。\n'+editFormat
   let raw
   try{raw=await this.model.ask(tag,user,{system:engineer+'You are debugging a multi-module browser game from measured evidence.',temperature:stale?.4:0})}
   catch(e){this.signal?.throwIfAborted();if(e.code==='FORGE_LIMIT'||/HTTP|fetch/.test(e.message))throw e;this.log({event:'skip',tag,why:e.message});stale++;continue}
   fs.writeFileSync(join(this.dir,tag+'.md'),raw)
   const wrong=[...raw.matchAll(/^\W*CHECK_WRONG:\s*(.+?)\s*\|\s*(.+)$/gm)].map(m=>[m[1],m[2]])
   if(wrong.length&&await this.recheck(wrong))best=await this.look(tag+'-checks')
   const now=await this.attempt(tag,raw,best)
   if(now){stale=now.cost<best.cost?0:stale+1;best=now;if(!stale)this.failed=[]}
   else stale++
  }
  return best
 }
 // The repairer cannot edit a check. A second reviewer decides, once per check.
 async recheck(wrong){
  this.disputed??=new Set()
  let changed=false
  for(const [name,why] of wrong){
   const i=(this.checks||[]).findIndex(c=>c.name===name)
   if(i<0||this.disputed.has(name))continue
   this.disputed.add(name)
   const v=await this.model.json('dispute',this.goal.slice(0,6000)+'\n\n源码\n'+this.sources()+'\n\n全部检查在同一局里依次执行，前面的步骤会影响后面\n'+JSON.stringify(this.checks.slice(0,i+1))+'\n\n有争议的是最后一项'+'\n\n开发者认为它写错了：'+why+'\n\n判断是检查脚本有错，还是产品没做到目标。只有脚本本身有错才改写，改写后必须验证同一个玩家可感知的结果，标准不能放宽。\n'+checkRules+'\n只输出 {"wrong":true或false,"reason":"...","check":{...改写后的检查，名称不变}}',v=>v.wrong===false||v.wrong===true&&validChecks([v.check])&&v.check.name===name,{system:'You are an impartial QA lead.'})
   this.log({event:'dispute',name,why,...v})
   if(v.wrong){this.checks[i]=v.check;changed=true}
  }
  if(changed)this.saveChecks()
  return changed
 }
 // Judge the named defects, not general taste: asked "which looks better", a vision model
 // praises the very artefacts that the round removed.
 async compare(a,b,defects){
  let votes=0
  for(const flip of [false,true]){
   const [x,y]=flip?[b,a]:[a,b]
   const pairs=['clean','fire'].filter(k=>x.r.shots[k]&&y.r.shots[k]).flatMap(k=>[{label:'图组 A · '+k,file:x.r.shots[k]},{label:'图组 B · '+k,file:y.r.shots[k]}])
   let v
   try{v=await this.model.json('compare','同一个游戏的两个版本，同一时刻的截图。已确认以下现象是缺陷，不是风格：\n'+defects.map((d,k)=>(k+1)+'. '+d.defect+' 期望：'+(d.want||'')).join('\n')+'\n\n逐条判断哪一组更接近期望，没有可见差别写 same。再检查是否有一组出现了另一组没有的严重新缺陷（黑屏、主体消失、界面缺失、严重过曝或过暗），没有写 none。粒子位置、枪口闪光和波次提示出现的时刻是随机的，不算差别。\n只输出 {"items":[{"n":1,"better":"A"或"B"或"same","seen":"看到的依据"}],"broken":"A"或"B"或"none","reason":"..."}',
    v=>Array.isArray(v.items)&&v.items.length&&v.items.every(x=>['A','B','same'].includes(x.better))&&['A','B','none'].includes(v.broken),{images:pairs,max:16000})}
   catch(e){this.signal?.throwIfAborted();this.log({event:'compare',flip,error:e.message});return 0} // no verdict, no change
   this.log({event:'compare',flip,...v})
   const sign=w=>(w==='B')!==flip?1:-1
   for(const x of v.items)if(x.better!=='same')votes+=sign(x.better)
   if(v.broken!=='none')votes-=3*sign(v.broken)
  }
  return votes
 }
 async polish(best,{rounds=6,patience=3}={}){
  if(this.model.images===false){
   this.note('当前服务仅支持文本，按浏览器实测检查曝光、可见性和性能，保留截图供人工验收')
   this.log({event:'visual-mode',mode:'metrics-only',screen:best.r.screen,shots:best.r.shots})
   return best
  }
  let stale=0;const skipped=[]
  for(let i=0;i<rounds&&stale<patience;i++){
   this.signal?.throwIfAborted()
   const tag='look'+(++this.round)
   this.note('看图返修 '+tag)
   const images=['menu','clean','live','fire'].filter(k=>best.r.shots[k]).map(k=>({label:'截图 '+{menu:'菜单',clean:'开始后静止',live:'开始后',fire:'开火瞬间'}[k],file:best.r.shots[k]}))
   const review=await this.model.json('review','目标\n'+this.goal.slice(0,9000)+'\n\n这是当前版本的真实截图。以挑剔的美术总监和玩家的眼光，只写截图里能直接看到的缺陷，按对体验的影响排序，最多 4 条。优先看：主体是否看得清、装备是否完整且位置合理、准星和界面是否完整、曝光、遮挡、穿帮、材质是否像色块。'+(skipped.length?'\n以下问题已经尝试过，暂时跳过：'+skipped.join('；'):'')+'\n只输出 [{"defect":"位置和现象","want":"应当是什么样"}]，没有明显缺陷时输出 []。',v=>Array.isArray(v)&&v.length<=8&&v.every(x=>typeof x.defect==='string'),{images,max:24000,system:'You are a demanding art director. Report only what is visible.'})
   this.log({event:'review',tag,review})
   if(!review.length)break
   const top=review.slice(0,stale?1:3)
   let raw
   try{raw=await this.model.ask(tag,'源码\n'+this.sources()+'\n\n美术总监根据附图指出\n'+top.map((x,k)=>(k+1)+'. '+x.defect+' 应当：'+(x.want||'')).join('\n')+'\n\n画面实测\n'+compact(best.r).slice(0,6000)+(this.failed.length?'\n\n此前被回滚的尝试\n'+this.failed.slice(-3).join('\n'):'')+'\n\n找到真正决定这些现象的代码并修改，数值改动要足够明显。不要删除功能，不要降低别处的质量。先说明根因，再给出修改。\n'+editFormat,{images,system:engineer,temperature:stale?.4:0})}
   catch(e){this.signal?.throwIfAborted();if(/HTTP|fetch/.test(e.message))throw e;this.log({event:'skip',tag,why:e.message});stale++;continue}
   fs.writeFileSync(join(this.dir,tag+'.md'),raw)
   const now=await this.attempt(tag,raw,best,async n=>await this.compare(best,n,top)>0)
   if(now){best=now;stale=0;this.failed=[]}else{stale++;skipped.push(top[0].defect.slice(0,80))}
  }
  return best
 }
 // Everything a stronger model or a person needs, written locally. Nothing is sent anywhere.
 handoff(best){
  const file=join(this.dir,'求助说明.md')
  fs.writeFileSync(file,'# 需要更强的模型或人工处理\n\n本地模型连续多轮没有进展。工程目录 '+this.root+'\n\n## 仍存在的问题\n'+best.issues.map(x=>'- '+x.text.slice(0,600)).join('\n')+'\n\n## 已回滚的尝试\n'+this.failed.map(x=>'- '+x).join('\n')+'\n\n## 截图\n'+Object.values(best.r.shots).map(x=>'- '+x).join('\n')+'\n')
  return file
 }
}
