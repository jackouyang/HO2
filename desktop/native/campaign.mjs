// HO2 Native vertical slice scheduler. Shared-state ES modules, verified before
// enabling optional work. Only the requesting agent sees the whole brief in phase 1.
import {join} from 'node:path'
import fs from 'node:fs'
import {localRequest} from '../harness.mjs'
import {account} from './budget.mjs'
import {allocate,link,bootstrap,wrap,checkpoint,clean} from './segments.mjs'
import {accept as finish} from './campaign-review.mjs'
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
  const grant=allocate(meter(),want,{progress:list(root).length>=2,...policy})
  const answer=await localRequest(cfg,{messages:[brief('system',role),brief('user',task)],...extra,max_tokens:grant.cap},signal,grant.timeout)
  const actual=meter(),spent=actual.tokens-grant.used.tokens,stop=rows(api).at(-1).stop
  if(actual.calls!==grant.used.calls+1||spent>grant.cap)throw Error('usage discrepancy')
  journal(join(logs,'stream.jsonl'),{turn:actual.calls,stage:label,stop,...answer})
  journal(join(logs,'budget.jsonl'),{...grant,actual,spent,label,borrowed:Math.max(0,actual.tokens-Math.max(grant.used.tokens,17900))})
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
 const modules=[]
 const contract='技术环境为 Three.js r170 离线网页。宿主按顺序调用各文件的 install(G, THREE)，G 为共享对象，初始为空。只输出当前函数体，禁止 import、export、外层函数、重复声明 G 或 THREE。只通过 G 共享信息，其他变量均为文件私有。无外部资产、无 addons。用米和秒，前方为 -Z，玩家从空旷处面向场内。'
 const plan=(await ask('plan','你是 HO2 Native 制作人。把用户需求压缩成六行纯文本交给分工明确的模块作者。每行不超过55个汉字。依次写标题与美术方向、场景设定、玩家控制和装备、核心玩法、特效、气氛音效。只写用户想要的效果，不写接口和技术清单。先完成小而可玩的关卡，再分层增强。',prompt,450)).content||''
 log('plan',{plan})
 const jobs=[
 ['index.html','写完整 HTML 和精炼的内联 CSS。仅包含一个真实开始按钮 #start（文字为开始游戏），游戏 HUD #hud，状态信息层 #message。元素直接放在 body，画布由运行时加入，UI 叠在顶层，信息层不能拦截输入。不要 script、canvas、其他按钮或加载遮罩。兼顾开始、暂停和重新开始时复用同一按钮。',800,1450],
 ['scene.js','只创建 G.renderer (WebGLRenderer 并把 canvas 加入 body)、G.scene、G.camera (PerspectiveCamera)、G.colliders (世界坐标 THREE.Box3 数组)。做一个有氛围的小场地，灯光、地面、可碰撞掩体、远景和 resize。场地中心是原点，留出中央通行和瞄准区。使用符合日暮环境的可读曝光和清楚的明暗层次。复杂装饰留给后续模块。不要游戏循环。',1100,1900],
 ['control.js','只实现玩家运动和相机。初始化 G.player={pos:Vector3,health:100,shield:50,energy:30}。写 G.move(dt) 和键鼠监听，含碰撞、奔跑、蹲跳、转向、右键聚焦、行走反馈。G.active 时才运动。控制 G.firing 布尔值反映左键，R 充能。锁鼠由后面的菜单负责。不要画武器、不要射击逻辑、不要主循环。',1050,1800],
 ['encounter.js','只实现可战斗的五波敌人和计分，按消灭目标计分。G.reset() 重置对局，G.combat(dt) 更新敌人追踪攻击玩家和命中。暴露 G.score、G.wave、G.enemies（当前活敌数组，每项含 mesh 和 hp 供宿主观察）。由 G.shoot() 统一结算每发的能量与命中，从画面中心射线判定最近可见目标或场景，结算伤害、遮挡、死亡，基础命中反馈，返回命中点或 null。销毁时调用可选 G.explode?.(世界坐标)。生命耗尽或胜利时调用 G.end(消息)。不要 UI、绑定键鼠、枪模、主循环、粒子大特效。',1400,2300],
 ['loop.js','只完成启动、暂停继续、失败重开、HUD、战斗时序和持续的 requestAnimationFrame 渲染。用已有接口。用户点击开始时锁鼠并进入战斗，Esc 暂停，按钮可继续或重开。G.active 时每帧调用 G.move 和 G.combat，处理 G.firing、射速并触发 G.shoot() 和 G.onShot?.(命中点)。提供基础开火反馈。每帧调用 G.detail?.(dt) 和 G.fx?.(dt)，供以后模块使用。不要重写已有系统。',1050,1850]
 ]
 const extras=[
 ['effect.js','优先完成用户要求的爆炸表现，安装 G.explode(世界坐标) 与每帧 G.fx(dt)。添加可瞄准触发的能源装置，G.cores 数组暴露活装置（每项含 mesh）供只读观察。接入已有命中逻辑。按用户要求控制高负载下的渲染成本，优先保证爆炸阶段变化。',2000,2900],
 ['equipment.js','优先补强第一人称装备、射击手感和空间音效。武器根对象 G.weapon 供观察。使用 G.onShot 和 G.detail 接入已运行系统，保留已有钩子，按需在用户交互时启动音频。',1750,2550],
 ['art.js','只增强现有场景的环境美术、光影层次、材质与工业细节。将真实可见的表面细节和构图摆在数量前面。保留可视性和可移动性，控制绘制成本。',1650,2350]
 ]
 const driver='你是 HO2 Native 的模块作者。直接返回一个代码块，不解释。每行一条紧凑语句，不写注释。只做本模块。必须在指定长度内收尾，避免重复已实现功能。'
 const graph=jobs.map(([n,,size])=>n).join(' → ')
 async function make([name,job,target,want],optional){
  const html=name==='index.html'
  let prefix='',feedback='',last='',repeated=false
  const initial=(optional?'完整需求供参考，只实现分给你的部分。\n'+prompt:'制作简报\n'+plan)+'\n模块顺序 '+graph+'\n'+(html?'':contract+'\n已安装模块，仅供查阅。\n'+all())+'\n只写 '+name+'。'+job+'\n上限约 '+target+' tokens，约 '+Math.ceil(target/22)+' 行，务必简练。'
  for(let attempt=0;attempt<(optional?3:4);attempt++){
   const cont=!!prefix
   const tail=cont?'\n上次输出在文件中途截断。已保存的代码如下，开头及最后一行一律不得重复。仅写最后一行之后的缺失结尾，尽快结束当前模块，不加新内容。\n'+prefix.slice(-9000):''
   const a=await ask((cont?'resume:':'write:')+name,driver,initial+tail+feedback,cont?1150:want,{essential:!optional,continuation:cont})
   let src
   try{src=stitch(prefix,a.content||'')}catch(e){
    if(repeated)throw e
    repeated=true;feedback='\n拒绝前缀重复。接在这一行后面，写完剩余部分：'+prefix.split('\n').at(-1);continue
   }
   fs.writeFileSync(join(drafts,a.turn+'-'+name+'.txt'),src)
   if(a.stop==='length'&&!/\n\s*```\s*$/.test(a.content)){
    prefix=checkpoint(src);feedback=''
    log('checkpoint',{name,turn:a.turn,chars:prefix.length})
    continue
   }
   if(html)src=src.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<\/body>/i,'<script type="module" src="./entry.js"></script></body>')
   const files=html?{[name]:src,'entry.js':bootstrap([])}:{[name]:wrap(src),'entry.js':registry([...modules,name])}
   const test=validate({...tree(),...files},name)
   if(test.ok&&(!html||src.includes('./entry.js')))return files
   last=test.error||'Missing <body></body>'
   const line=Number(last.match(/\[stdin\]:(\d+)/)?.[1])
   if(!html&&line>4){
    prefix=src.split('\n').slice(0,line-4).join('\n')
    feedback='\n修复语法错误并续写，之前有误的尾部：\n'+src.slice(prefix.length).slice(0,3500)+'\n'+last
   }else{prefix='';feedback='\n仅修复此文件：'+last+'\n'+src.slice(0,7000)}
   log('invalid',{name,issue:last})
  }
  throw Error('unfinished '+name+' '+last)
 }
 for(const job of jobs){
  const files=await make(job,false);await save(root,ops,files)
  if(job[0]!=='index.html')modules.push(job[0])
  log('accepted',{module:job[0]})
 }
 const trial=async(where,ledger)=>{
  await invoke(where,ledger,'test',{})
  const t=rows(ledger).at(-1),probe=t.pass?await io.probe(where,join(logs,'playable',stamp(where))):null
  const r={pass:!!(t.pass&&probe?.ok),probe,errors:t.report?.failures??t.out}
  log('playable',{candidate:stamp(where),...r})
  return r
 }
 let outcome=await trial(root,ops)
 const memory=new Trail(),history=[]
 const tools=io.tools.filter(t=>t.name==='edit_file').map(t=>({type:'function',function:{name:t.name,description:t.description,parameters:t.inputSchema}}))
 for(let i=0;!outcome.pass&&i<4;i++){
  const current=tree()
  memory.remember(current,i,'game')
  let a
  try{a=await ask('integration','HO2 Native 集成调试。根据运行现场定位根因。直接调用 edit_file 修复，使用很短的唯一匹配字符串。不要改测试和删功能。',all()+'\n实际故障 '+pack(outcome).slice(0,4800)+'\n历史 '+pack(history).slice(-1700),1100,{}, {tools,tool_choice:'auto'})}
  catch(e){if(e.message==='construction reserve')break;throw e}
  const p=memory.propose(current,a.tool_calls||[],Object.keys(current)),edits=Object.fromEntries(p.edits.map(t=>[t.name,t.content]))
  const check=validate({...current,...edits},'repair')
  history.push({blocked:p.blocked,changed:p.changed,errors:p.errors,syntax:check.error})
  log('repair',history.at(-1))
  if(!check.ok||!p.edits.length)continue
  await save(root,ops,edits)
  outcome=await trial(root,ops)
 }
 if(outcome.pass){
  log('first-playable',{modules,used:meter()})
  for(const job of extras){
   const used=meter(),name=job[0]
   if(used.calls>=19||used.tokens>16400||used.ms>254000)break
   try{
    const files=await make(job,true)
    const dir=fs.mkdtempSync(join(logs,'candidate-')),work=join(dir,'project'),ledger=join(dir,'tools.jsonl')
    fs.cpSync(root,work,{recursive:true})
    await save(work,ledger,files)
    let test=await trial(work,ledger)
    if(!test.pass&&meter().tokens<15300){
     const repair=await ask('retry:'+name,'根据实际运行错误修复新增模块。只调用 edit_file，做精确的最短替换，不删功能。',all()+'\n新增 '+name+'\n'+files[name]+'\n故障 '+pack(test).slice(0,2300),680,{}, {tools,tool_choice:'auto'})
     const p=memory.propose({...tree(),...files},repair.tool_calls||[],[name])
     if(p.edits.length&&validate({...tree(),...files,[name]:p.edits[0].content},'retry').ok){
      files[name]=p.edits[0].content
      await save(work,ledger,{[name]:files[name]})
      test=await trial(work,ledger)
     }
    }
    if(test.pass){await save(root,ops,files);modules.push(name);log('upgrade',{name})}
    else log('discard',{name,reason:'functional regression'})
   }catch(e){signal.throwIfAborted();log('discard',{name,reason:e.message});break}
  }
 }
 if(io.missingFiles(root).length)throw Error('unresolved asset')
 await finish({...opts,tree,save,validate,memory,meter,tools})
}
