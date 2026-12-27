'use strict'
async function computerPanel(q=$('question').value){
 if(starting||S.busy||S.engineering.live)return notify('请先结束正在进行的任务或工程')
 if(threadMeta?.trashed||latest||attachment||prior||selected)return notify('请先返回当前对话并处理附件或引用')
 modal('操作电脑',true)
 const grid=el('div','','cuGrid'),left=el('div'),right=el('div')
 grid.append(left,right);body.append(grid)
 const title=el('div','','cuHeader'),count=el('span','按需启动')
 title.append(icon('monitor'),el('strong','自动选择应用'),count)
 const search=el('input')
 search.type='search';search.placeholder='搜索应用或窗口标题';search.setAttribute('aria-label',search.placeholder)
 const chosen=el('div','','cuChosen'),list=el('div','','cuWindows'),status=el('div','正在查找窗口…','fine')
 const intro=el('div','','autoIntro'),manual=btn('手动指定窗口',()=>toggle(true),'outline','monitor')
 manual.id='cuManual'
 const examples=el('div','','appExamples')
 intro.append(el('strong','说出你想要的结果'),el('p','HO2 会判断需要哪些应用，定位窗口并核对结果。','fine'),examples)
 for(const [name,sample] of [['做一份表格和简报','把三地销量整理成电子表格，计算合计，再生成一份工作简报。上海 128，北京 96，广州 75。'],['打开计算器','打开计算器'],['查看已有窗口','操作电脑，只查看标题含「项目看板」的窗口，列出可用的按钮。']])examples.append(btn(name,()=>{goal.value=sample;sync();goal.focus()},'outline','arrow'))
 const picker=el('div');picker.hidden=true;picker.append(search,chosen,list,status)
 left.append(title,intro,picker,manual)
 const goal=el('textarea')
 goal.id='computerGoal';goal.rows=3;goal.maxLength=5000;goal.value=q;goal.placeholder='例如，把三地销量做成表格，算出合计，写一份简报。'
 const g=el('label','要完成什么？');g.htmlFor=goal.id;g.style.marginTop='0'
 const policy=el('div','','cuModes')
 policy.setAttribute('role','radiogroup');policy.setAttribute('aria-label','确认方式')
 right.append(g,goal,el('label','确认方式 · 仅本次任务'),policy)
 let mode='smart',rows=[],loading=false,autoApps=true
 const picks=new Map()
 for(const [id,label,help] of [
  ['ask','逐步确认','每次操作前都展示具体动作。'],
  ['smart','智能确认','自动浏览和填写常用空字段，遇到不确定的动作先问。'],
  ['auto','窗口内自主','还可填写其他空字段、操作你点名的控件。高风险动作仍会询问。']
 ]){
  const row=el('label','','cuMode'),radio=el('input'),info=el('div')
  radio.type='radio';radio.name='cuApproval';radio.value=id;radio.checked=id===mode
  radio.onchange=()=>{mode=id;sync()}
  const line=el('strong',label)
  if(id==='smart')line.append(el('span','推荐','cuBadge'))
  info.append(line,el('small',help));row.append(radio,info);policy.append(row)
 }
 const visual=el('input');visual.type='checkbox'
 const option=el('label','','checkChoice')
 option.append(visual,el('span','允许视觉模型按需查看窗口截图'))
 right.append(option)
 body.append(el('div','仅在本机执行 · 本地模型会读取目标窗口文字，请避开敏感内容。Office 文件保存在 F 盘本次交付目录。','cuNotice'))
 const start=btn('开始任务',async()=>{
  if(start.disabled)return
  const windows=[...picks].map(([key,readOnly])=>({key,readOnly}))
  const request={question:goal.value.trim(),project:S.project.id,replyTo:T?.id,windows,autoApps,image:visual.checked,approval:mode}
  start.disabled=true;close();draft(request.question)
  await sendRequest(request)
 },'primary','arrow')
 start.id='startComputer'
 const sync=()=>{
  count.textContent=autoApps?'按需启动':'已选 '+picks.size+' / 4'
  start.disabled=loading||(!autoApps&&!picks.size)||!goal.value.trim()
  start.querySelector('span').textContent=mode==='auto'?'授权并开始':'开始任务'
 }
 const render=()=>{
  chosen.replaceChildren();list.replaceChildren()
  for(const [key,readOnly] of picks){
   const w=rows.find(v=>v.key===key)
   const row=el('div','','cuPick'),label=el('strong',w.title,'cut'),access=el('select')
   label.title=w.app+' · '+w.title
   access.setAttribute('aria-label',w.title+' 访问权限')
   access.append(new Option('仅查看','read'),new Option('可操作','write'))
   access.value=readOnly?'read':'write'
   access.onchange=()=>picks.set(key,access.value==='read')
   const remove=btn('×',()=>{picks.delete(key);render()})
   remove.title='移除 '+w.title
   row.append(label,access,remove);chosen.append(row)
  }
  const visible=rows.filter(w=>!picks.has(w.key)&&(w.app+' '+w.title).toLowerCase().includes(search.value.trim().toLowerCase()))
  for(const w of visible){
   const b=btn('',()=>{if(picks.size<4){picks.set(w.key,w.practice==='inbox');render()}},'cuRow')
   b.disabled=picks.size===4
   b.replaceChildren(icon('plus'),el('span',w.title,'cut'),el('small',w.app,'cut'))
   b.title=w.title;list.append(b)
  }
  status.textContent=picks.size===4?'已达到 4 个窗口的上限':visible.length?'点击添加 · 最小化的窗口需先还原':picks.size?'可继续搜索并添加其他窗口':'没有匹配的窗口，请还原后刷新。'
  sync()
 }
 const load=async exercise=>{
  loading=true;sync();picks.clear();list.replaceChildren();chosen.replaceChildren()
  status.textContent='正在查找窗口…'
  practice.disabled=refresh.disabled=true
  try{
   rows=await rpc(exercise?'computerPractice':'computerWindows')
   if(!list.isConnected)return
   if(exercise){
    for(const role of ['inbox','desk'])picks.set(rows.find(w=>w.practice===role).key,role==='inbox')
    search.value='HO2 · '
    if(!goal.value.trim())goal.value='从收件箱读取领取码，填到自助领取台，点击「核对领取码」，然后告诉我领取台显示的核对结果。'
   }
   render()
  }catch(e){status.textContent=e.message}
  finally{loading=false;practice.disabled=refresh.disabled=false;sync()}
 }
 search.oninput=()=>{if(!loading)render()};goal.oninput=sync
 const toggle=async (usePicker,exercise=false)=>{
  autoApps=!usePicker;intro.hidden=usePicker;picker.hidden=!usePicker
  title.querySelector('strong').textContent=usePicker?'任务窗口':'自动选择应用'
  manual.querySelector('span').textContent=usePicker?'改用自动选择':'手动指定窗口'
  manual.onclick=guard(()=>toggle(!usePicker));refresh.hidden=!usePicker
  picks.clear();sync();if(usePicker)await load(exercise)
 }
 const practice=btn('跨应用练习',()=>toggle(true,true),'outline','monitor'),refresh=btn('刷新窗口',()=>load(false),'outline')
 practice.id='computerPractice';practice.style.marginRight='auto'
 actions.append(practice,refresh,btn('取消',close,'outline'),start)
 refresh.hidden=true;sync();goal.focus()
 goal.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229&&!e.shiftKey){e.preventDefault();start.click()}}
}

function showComputerStep({taskId,requestId,step}){
 const box=$('computerStep')
 box.replaceChildren();box.hidden=!step;box.scrollTop=0
 if(!step)return
 const verb={scope:'应用授权',set:'替换文本',enter:'按下回车',point:'按画面点击',click:'点击',toggle:'切换状态',select:'选中',up:'向上滚动',down:'向下滚动',expand:'展开',collapse:'折叠'}
 const header=el('div','','cuHeader')
 header.append(icon('monitor'),el('strong',step.reason||'等待确认'),el('span',step.app+' · '+step.title,'cut'))
 box.append(header)
 const line=el('div','','cuCommand')
 line.append(el('b',verb[step.action]),el('span',step.control+' · '+step.role+(step.id==null?'':' #'+step.id)))
 box.append(line)
 if(step.action==='set')box.append(el('pre',step.text||'（清空输入框）'))
 if(step.preview){
  const img=el('img');img.src=step.preview;img.alt='动作前的所选窗口'
  const frame=el('div','','cuPreview')
  frame.append(img)
  if(step.marker){
   const marker=el('span','','cuTarget')
   marker.style.left=step.marker[0]+'%';marker.style.top=step.marker[1]+'%'
   frame.append(marker)
  }
  const detail=el('details');detail.open=step.action==='point'
  detail.append(el('summary',step.marker?'查看操作位置':'查看操作前的窗口截图'),frame);box.append(detail)
 }
 const controls=el('div','','actions')
 const decide=async allow=>{
  for(const b of controls.children)b.disabled=true
  try{await rpc('computerDecision',{taskId,requestId,allow})}finally{for(const b of controls.children)b.disabled=false}
 }
 controls.append(el('small','仅限这一步 · 两分钟后失效'),btn('拒绝并停止',()=>decide(false),'outline'),btn('允许这一步',()=>decide(true),'primary'))
 box.append(controls)
}
wire('computer',()=>computerPanel())
const sizeText=v=>v>=2**30?(v/2**30).toFixed(1)+' GiB':(v/2**20).toFixed(1)+' MiB'
const modeText={gpu:'显卡优先',hybrid:'显卡与内存分配',cpu:'CPU',insufficient:'当前资源不足'}
let transfer=null
function modelProgress(m){
 if(!transfer)return
 transfer.size=m.size
 const bar=$('transferBar')
 if(bar){
  bar.value=m.size
  $('transferStatus').textContent=sizeText(m.size)+' / '+sizeText(m.total)+' · '+Math.floor(100*m.size/m.total)+'%'
 }
}
function showTransfer(){
 modal('下载本地模型')
 const bar=el('progress')
 bar.id='transferBar';bar.max=transfer.bytes;bar.value=transfer.size||0
 const status=el('div','连接中…','fine');status.id='transferStatus'
 body.append(el('strong',transfer.file),bar,status,el('p','下载到 F 盘，完成后校验 SHA-256。关闭此面板可继续后台下载。','fine'))
 actions.append(btn('取消下载',()=>rpc('modelCancel'),'outline'),btn('后台下载',close,'primary'))
 modelProgress({size:transfer.size||0,total:transfer.bytes})
}
async function modelBrowser(){
 if(transfer)return showTransfer()
 modal('下载模型与硬件适配',true)
 const profile=el('section','正在读取硬件…','modelStatus')
 body.append(profile)
 const recommendations=el('div','','wbModels')
 body.append(recommendations)
 const configure=el('input');configure.type='checkbox'
 const autoLabel=el('label','','checkChoice')
 autoLabel.append(configure,el('span','下载并校验后设为下次加载配置 · 自动上下文，不切换正在使用的模型'))
 body.append(autoLabel)
 const repo=field('Hugging Face 公开仓库')
 repo.id='sourceRepo';repo.placeholder='输入 作者名/仓库名，或粘贴仓库网址'
 const results=el('section','','ggufOptions')
 const message=el('p','查询会将仓库名发送给 Hugging Face。仅列出可校验的单文件 GGUF，不上传项目信息。','fine')
 body.append(message,results)
 const search=btn('查询模型',async()=>{
  search.disabled=true
  results.replaceChildren();message.textContent='正在获取模型清单…'
  try{
   const r=await rpc('modelSearch',{repo:repo.value})
   if(!results.isConnected)return
   message.textContent=r.items.length?r.repo+' · '+r.items.length+' 个文件，按当前可用资源估算。请确认来源与许可。':'未找到支持的 GGUF。暂不支持私有仓库和分片。'
   for(const item of [...r.items].sort((a,b)=>Number(/Q4_K_M/i.test(b.file))-Number(/Q4_K_M/i.test(a.file)))){
    const row=el('div','','ggufItem'),label=el('div','','cut')
    label.append(el('strong',item.file,'cut'),el('small',sizeText(item.bytes)+' · '+modeText[item.mode]+(item.mode==='insufficient'?'':' · '+item.context/1024+'K · '+item.threads+' 线程')))
    label.title=item.file+'\nSHA-256 '+item.sha
    const get=btn('下载',async()=>{
     if(transfer)return showTransfer()
     transfer=item
     showTransfer()
     try{
      const name=await rpc('modelDownload',{token:item.token,configure:configure.checked})
      transfer=null
      if($('transferBar')){
       await settings()
       const pick=$('profile')
       if(pick&&[...pick.options].some(o=>o.value===name)){pick.value=name;pick.onchange()}
      }
      notify('已校验并加入本地模型库，未切换当前模型。')
     }catch(e){
      transfer=null
      if($('transferBar'))close()
      notify(e.message)
     }
    },'outline')
    get.disabled=item.mode==='insufficient'||item.bytes+512*1024**2>hw.freeDisk
    row.append(label,get);results.append(row)
   }
  }catch(e){message.textContent=e.message}
  finally{search.disabled=false;if(results.firstChild)results.scrollIntoView({block:'nearest'})}
 },'primary','search')
 repo.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();search.click()}}
 actions.append(btn('返回设置',settings,'outline'),search)
 search.disabled=true
 const hw=await rpc('hardware')
 search.disabled=false
 if(!profile.isConnected)return
 configure.disabled=!hw.runtime
 modelRecommendations(recommendations,hw,repo,search)
 profile.replaceChildren(el('strong',hw.gpu||hw.cpu),el('div',(hw.gpu?'可用显存 '+sizeText(hw.gpuFree)+' / '+sizeText(hw.gpuTotal)+'　':'')+'可用内存 '+sizeText(hw.ramFree)+' / '+sizeText(hw.ramTotal),'modelDesc'),
  el('div',hw.runtime?'llama.cpp · 加载时重新估算显存分配和上下文。架构支持取决于本机运行时。':'找不到支持的 llama.cpp 运行时。下载后暂时无法加载。','fine'))
}
