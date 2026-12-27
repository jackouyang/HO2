function unfinished(t){
 const w=t.harness?.work
 return !!(t.mode==='engineering'&&t.end&&(t.unfinished||(
  t.engine==='web'&&t.quality==='unchecked'&&t.status==='answered'&&t.harness?.repair&&
  w?.base&&w.base===w.revision&&t.records?.some(r=>r.status==='failed'))))
}
function renderInteraction(r){
 const area=$('interaction')
 if((area.dataset.request||'')===(r?.requestId||''))return
 area.dataset.request=r?.requestId||''
 area.replaceChildren();area.hidden=!r
 $('question').hidden=!!r
 if(!r)return
 const group=el('div','','actions'),parts=[]
 const respond=async reply=>{
  const buttons=[...group.querySelectorAll('button')]
  if(buttons.some(b=>b.disabled))return
  buttons.forEach(b=>b.disabled=true)
  try{await rpc('engineeringReply',{requestId:r.requestId,taskId:r.taskId,...reply})}
  finally{buttons.forEach(b=>b.disabled=false)}
 }
 const heading=el('strong',r.kind==='approval'?'确认本次操作':'需要你决定')
 area.append(heading,el('small',S.project.name+' · '+S.project.path,'path'))
 if(r.kind==='approval'){
  const info=[r.tool,r.reason,r.displayReason].filter(Boolean).map(s=>typeof s==='string'?s:JSON.stringify(s,null,2))
  area.append(el('p',[...new Set(info)].join('\n')),el('pre',typeof r.args==='string'?r.args:JSON.stringify(r.args,null,2)))
  group.append(btn('拒绝',()=>respond({allow:false}),'outline'),btn('仅允许这一次',()=>respond({allow:true}),'outline'))
 }else{
  for(const [i,q] of r.questions.entries()){
   const box=el('fieldset')
   box.append(el('legend',q.question))
   if(q.detail)box.append(el('pre',q.detail))
   const choices=[],custom=el('textarea')
   custom.rows=1;custom.maxLength=5000
   custom.placeholder=q.options?.length?'其他回答':'输入回答'
   custom.setAttribute('aria-label',q.question)
   for(const o of q.options||[]){
    const line=el('label','','checkChoice'),option=el('input')
    option.type=q.multiSelect?'checkbox':'radio';option.name='choice-'+i;option.value=o.label
    option.onchange=()=>{if(!q.multiSelect)custom.value=''}
    choices.push(option)
    line.append(option,el('span',o.label+(o.description?'　'+o.description:'')))
    box.append(line)
   }
   custom.oninput=()=>{if(!q.multiSelect&&custom.value.trim())choices.forEach(c=>c.checked=false)}
   custom.onkeydown=e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){
     e.preventDefault()
     if(!e.repeat)group.querySelector('.primary').click()
    }
   }
   box.append(custom);area.append(box)
   parts.push(()=>({id:q.id,selected:choices.filter(c=>c.checked).map(c=>c.value),custom:custom.value.trim()}))
  }
  group.append(btn('跳过',()=>respond({skip:true}),'outline'),btn('回答并继续',async()=>{
   const answers=parts.map(f=>f())
   if(answers.some(a=>!a.selected.length&&!a.custom))return notify('请完成每个问题，或选择跳过')
   await respond({answers})
  },'primary','arrow'))
 }
 area.append(group)
}
function engineeringState(){
 const f=S.engineering||{}
 renderInteraction(f.interaction)
 $('engineText').textContent=f.opening?'正在启动…':f.running?'工程执行中':'工程信息'
 $('engine').classList.toggle('lit',!!f.live)
 $('engine').disabled=!!f.opening
 $('stopEngine').hidden=!f.live
 const shortcut=$('teamDemo'),back=S.project.id===S.boardId
 // Switching puts the selected project first and its predecessor second.
 const target=back?S.projects[1]:S.projects.find(x=>x.id===S.boardId)
 shortcut.hidden=!target||(!back&&!!f.live)
 shortcut.disabled=!!(S.busy||f.opening)
 shortcut.dataset.target=target?.id||''
 const label=back?'返回 · '+(target?.name||'上一项目'):'团队开发示例 · 迭代看板'
 shortcut.replaceChildren(icon(back?'arrow':'people'),el('span',label,'cut'))
 shortcut.classList.toggle('backToProject',back)
 shortcut.title=label+(target?'\n'+target.path:'')
}
async function chooseEngineering(){
 modal('工程信息')
 const f=S.engineering
 body.append(el('strong',S.project.name),el('div',S.project.path,'path'),
  el('p',f?.live?'已授权的项目检查 · '+(f.approved.join('、')||'无'):'直接描述目标并按 Enter。需要修改项目时，会先在这里确认目录和授权。'),
  el('p','任务进度、问题、操作确认和验收结果都在原对话中。','fine'))
 actions.append(btn('返回对话',()=>{close();$('question').focus()},'primary'))
}
async function continueOriginal(t){
 if(S.busy||starting)return notify('请先等待当前操作完成')
 if(threadMeta?.trashed||latest)return notify('请先返回有效对话')
 if(T!==t||$('question').value.trim()||attachment||selected||prior)return notify('请先处理输入框中的草稿或引用')
 const request={question:'继续原任务',replyTo:t.id,resumeOriginal:true}
 const pre=await rpc('engineeringPlan',request)
 if(T===t&&!S.busy)showEngineering(pre,request)
}
function showEngineering(pre,request){
 if(pre.product){
  modal('自主交付 · 离线网页')
  body.append(el('strong',S.project.name),el('div',pre.path,'path'),el('p',pre.question))
  const stages=el('div','','vaultReceipt')
  stages.append(el('strong','从需求到可打开的成品'),el('div',pre.forge?'本地模型写契约、逐个模块开发，工作台在离线浏览器里实际操作、看截图并反复返修，变差的修改自动撤回。大型游戏通常需要一小时以上，期间会占满显卡，可随时停止。仍有未通过项时会如实列出。':'本地模型拆分任务、开发并编写测试。工作台在隔离浏览器执行操作，失败后最多返修四次，只有通过的版本才提供打开入口。'))
  body.append(stages,el('p','读取当前项目的 HTML、脚本、样式以及根目录说明。自动补齐可复用的本地依赖，生成的网页与原版分开保存。仅在信任此项目时继续。','fine'))
  const go=btn('开始自主交付',async()=>{
   go.disabled=true;close();await sendRequest(request,pre.token,[],false,false,'offline',true)
  },'primary')
  go.id='confirmProduct'
  actions.append(btn('返回',close,'outline'),go)
  return
 }
 modal(request.resumeOriginal?'继续原任务':'确认工程任务',true)
 const overview=el('div','','projectBox')
 overview.append(el('strong',S.project.name),el('div',pre.path,'path'))
 const tags=el('div','','stackTags')
 for(const word of [...pre.stack.stacks,pre.model,Math.floor(pre.context/1024)+'K'])tags.append(el('span',word))
 overview.append(tags);body.append(overview)
 if(pre.question){
  body.append(el('strong',pre.question))
  planReview(pre)
  if(pre.prompt!==pre.question){
   const detail=el('details')
   detail.append(el('summary',pre.sessionId?'续接原工程对话 · 查看本轮输入':'查看本轮输入与附带资料'),el('pre',pre.prompt))
   body.append(detail)
  }
 }
 body.append(el('p','此操作直接在上面的项目目录工作，可能更改文件。请先保存重要内容，建议使用 Git 分支。工作台的副本撤销不适用于工程任务。','warningBox'))
 const choices=[]
 if(pre.stack.checks.length){
  body.append(el('strong','本次工程允许的项目检查'))
  for(const name of pre.stack.checks){
   const box=el('input');box.type='checkbox';box.value=name;box.checked=pre.approved.includes(name)
   box.disabled=pre.live||!pre.stack.available.includes(name)
   const line=el('label','','checkChoice')
   line.append(box,el('code',name))
   if(!pre.stack.available.includes(name))line.append(el('small','检查不可用'))
   body.append(line);choices.push(box)
  }
  body.append(el('p',pre.live?'授权沿用至工程结束。调整检查项需先结束工程。':'勾选后，模型可重复执行，工作台也会独立复测。根目录的测试入口或配置有变时需要重新授权。检查会运行项目代码及其改动，脚本使用当前账户权限，可能访问网络。只勾选可信项目。','fine'))
 }else body.append(el('p','未发现可自动复测的项目检查。验收卡会标明未验证的内容。','fine'))
 const auto=el('input');auto.type='checkbox';auto.id='autoJourney'
 if(pre.journey){
  auto.checked=true
  const j=pre.journey, label=el('label','','checkChoice'),detail=el('details')
  label.append(auto,el('span','启动本机浏览器验收 '+j.entry+' · 两个尺寸 · '+j.steps.length+' 步 · 截图交本机模型审视'))
  detail.append(el('summary','查看验收输入和性能预算'),el('pre',JSON.stringify(j,null,2)))
  body.append(label,detail)
  if(j.csv)body.append(el('p','仅在本机留存下载文件作为验收证据。'+(pre.learning?'通过后可复用对账规则，其他项目看不到本次数据。':'跨项目学习已暂停。'),'fine'))
  if(Object.keys(j.limits).length)body.append(el('small','本计划需勾选能输出业务指标的项目检查。','fine'))
  if(pre.resume)body.append(el('p','若版本未变将续验，跳过已完成的写入。','fine'))
 }
 const retry=el('input');retry.type='checkbox';retry.id='retryOnce'
 if(pre.question&&pre.plan.repair&&(choices.length||pre.journey)){
  const line=el('label','','checkChoice')
  line.append(retry,el('span','允许同范围内中断恢复一次、验收失败后返修一次并复测'))
  const sync=()=>{retry.disabled=!auto.checked&&!choices.some(x=>x.checked);if(retry.disabled)retry.checked=false}
  auto.onchange=sync;choices.forEach(b=>b.addEventListener('change',sync));sync();body.append(line)
 }
 const resourceMode=pre.plan?.repair&&!pre.resume?pickSelect('共享资源 · 整个工程任务',[
  ['offline','自动复用本机资源 · 离线'],
  ['online','本机优先，缺失时从 npm 或 jsDelivr 下载'],
  ['off','不处理依赖']
 ],'offline'):null
 if(resourceMode)body.append(el('small','可补齐项目依赖并备份已识别的占位库。允许下载会发送现有和本轮新增依赖的包名及版本。','path'))
 const trust=el('input');trust.type='checkbox';trust.id='trustProject'
 const label=el('label','','checkChoice trust');label.append(trust,el('span','我信任此项目，允许 HO2 在该目录直接工作'))
 body.append(label)
 const go=btn(request.resumeOriginal?'确认继续':'执行工程任务',async()=>{
  if(!trust.checked)return
  go.disabled=true
  const approved=choices.filter(x=>x.checked).map(x=>x.value)
  close()
  try{await sendRequest(request,pre.token,approved,retry.checked,auto.checked,resourceMode?.value)}catch(e){notify(e.message)}
 },'primary')
 go.id='confirmEngine';go.disabled=true
 trust.onchange=()=>{go.disabled=!trust.checked}
 actions.append(btn('返回',close,'outline'),go)
}
function engineeringCard(card,t){
 if(t.engine==='product'){
  if(t.product?.totalChecks!==undefined)card.append(el('p','玩法检查 '+t.product.passedChecks+'/'+t.product.totalChecks+' · 模型输出 '+Math.round(t.product.output/1000)+'K token'+(t.product.frame?' · 帧时间 P95 '+t.product.frame.p95.toFixed(1)+' ms':''),'vaultReceipt'))
  else if(t.product)card.append(el('p',t.product.tests.length+' 条旅程 · '+t.product.tests.reduce((a,b)=>a+b,0)+' 步实测 · 第 '+t.product.attempts+' 版通过','vaultReceipt'))
  return
 }
 const approved=t.approved||[]
 const marker=el('div','','engineeringNote')
 const blocked=unfinished(t)
 marker.append(el('div',S.engineering?.interaction?.taskId===t.id?'请在下方回答或确认，原任务会接着执行。':blocked?'已保留原要求。继续前会核对当前文件和授权。':t.end?'本轮直接操作项目，请核对变更。':'正在当前项目中执行，提问和操作确认将出现在输入区。','fine'))
 if(blocked&&!latest&&!threadMeta?.trashed)marker.append(btn('继续原任务',()=>continueOriginal(t),'primary','arrow'))
 if(t.resources?.summary)marker.append(el('div','共享资源 · '+t.resources.summary,'fine'))
 card.append(marker)
 deliveryReview(card,t)
 if(t.verification?.length){
  for(const step of t.verification){
   const detail=el('details');detail.open=step.exit!==0
   detail.append(el('summary',step.label+' · 退出码 '+(step.exit??'未取得')+' · '+step.ms+' ms'),el('pre',step.output))
   card.append(detail)
  }
 }else if(approved.length)card.append(el('small','本次已授权 '+approved.join('、'),'path'))
 if(t.retro){
  const r=t.retro,detail=el('details')
  detail.append(el('summary','工程复盘 · '+r.total+' 次工具调用 · '+r.failed+' 次失败 · '+r.recovered+' 次后续成功'))
  detail.append(el('p','按主会话同名工具先失败、后成功统计，连续失败合并计一次恢复。'))
  for(const s of r.advice)detail.append(el('p',s))
  const save=btn('加入项目记忆',()=>confirmAction('保留本次经验','将这些建议附加到当前项目记忆，可在右侧编辑或删除。','保存',async()=>{
   const parts=[S.project.memory||'',...r.advice.filter(s=>!S.project.memory?.includes(s))].filter(Boolean)
   const text=parts.join('\n')
   if(text.length>1400)throw Error('记忆空间不足，请先整理项目记忆')
   await rpc('remember',{id:S.project.id,text});S.project.memory=text;showPanel('memory')
  }),'outline')
  if(r.advice.length)detail.append(save)
  card.append(detail)
 }
}
wire('engine',chooseEngineering)
wire('stopEngine',()=>confirmAction('结束工程','关闭本机 DSH 进程并停止其后台作业。工程文件和对话保留。','结束工程',async()=>{await rpc('engineeringStop');await loadFiles()}))
wire('teamDemo',async()=>{
 const id=$('teamDemo').dataset.target
 if(!id||starting||S.busy)return
 if(attachment)return notify('请先处理未发送的附件，再切换项目')
 if(S.engineering.live)return confirmAction('返回上一项目','需要先结束当前 DSH 工程和后台作业。项目文件和对话会保留。','结束工程并返回',async()=>{
  await rpc('engineeringStop')
  await switchTo({id})
 })
 await switchTo({id})
})
window.bootWorkbench()
