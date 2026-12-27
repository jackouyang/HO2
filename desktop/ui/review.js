'use strict'
const experienceLabels={visual:'画面',audio:'声音',performance:'性能'}
const experienceHints={visual:'同机位对比主次、可读性、遮挡与小窗口表现',audio:'记录触发动作、音量和时序，留意静音与削波',performance:'记录设备、场景、原始值和复测值，注明单位'}
function planReview(pre){
 const plan=pre.plan
 const box=el('section','','runPlan')
 box.append(el('strong',plan.complex?'分阶段交付':'直接执行'))
 const steps=el('ul')
 for(const item of plan.criteria)steps.append(el('li',item))
 box.append(steps)
 if(plan.complex)box.append(el('small','仅用合成小题试用本机模型，同配置的结果复用 24 小时。','fine'))
 if(pre.summary){
  const prev=el('details')
  prev.append(el('summary','上次交接记录'),el('p',pre.summary))
  box.append(prev)
 }
 body.append(box)
}
function experienceReview(t,kind){
 const h=t.harness
 modal('体验验收 · '+experienceLabels[kind],true)
 body.append(el('p',experienceHints[kind],'fine'))
 let images=[],epoch=0
 const gallery=el('div','','framePair')
 const render=()=>{
  gallery.replaceChildren()
  images.forEach((url,i)=>{
   const pic=el('img')
   pic.src=url;pic.alt=images.length===2?(i?'改后':'改前'):'成品'
   const fig=el('figure')
   fig.append(pic,el('figcaption',pic.alt))
   gallery.append(fig)
  })
 }
 const feedback=el('div','','visualAdvice')
 if(kind==='visual'){
  const files=el('input')
  files.type='file';files.multiple=true;files.accept='image/jpeg,image/png'
  files.setAttribute('aria-label','选择截图')
  const inspect=btn('请本机模型看图',async()=>{
   const version=epoch
   inspect.disabled=true;feedback.textContent='本机看图中…'
   try{
    const r=await rpc('reviewVision',{id:t.id,images})
    if(version===epoch)feedback.textContent=r.model+' · 参考意见\n'+r.text
   }catch(e){if(version===epoch)feedback.textContent=e.message}
   finally{inspect.disabled=!images.length}
  },'outline')
  inspect.disabled=true
  const swap=btn('交换顺序',()=>{epoch++;images.reverse();render();feedback.textContent=''},'outline')
  swap.hidden=true
  files.onchange=guard(async()=>{
   const version=++epoch
   images=[];render();feedback.textContent='';inspect.disabled=true;swap.hidden=true
   const selected=[...files.files]
   if(selected.length>2||selected.some(f=>f.size>2097152||!['image/jpeg','image/png'].includes(f.type)))throw Error('请选择一到两张 PNG 或 JPEG，每张不超过 2 MiB')
   const data=await Promise.all(selected.map(f=>new Promise((ok,no)=>{
    const reader=new FileReader()
    reader.onload=()=>ok(reader.result);reader.onerror=()=>no(Error('图片无法读取'));reader.readAsDataURL(f)
   })))
   await Promise.all(data.map(src=>{const pic=new Image();pic.src=src;return pic.decode()}))
   if(version!==epoch)return
   images=data;render();inspect.disabled=!data.length;swap.hidden=data.length!==2
  })
  body.append(el('p','可选一张成品图或两张对照图。只在点击看图时发给本机模型，提交观察后截图随本次记录保存。','fine'),files,gallery,swap,inspect,feedback)
 }
 const note=field('实际观察与依据','textarea',h.notes[kind]||'')
 note.rows=3;note.maxLength=500;note.placeholder=experienceHints[kind]
 const save=async result=>{
  if(!note.value.trim()){note.focus();return notify('请先填写实际观察结果')}
  const updated=await rpc('reviewEvidence',{id:t.id,kind,result,note:note.value,images})
  close()
  if(T?.id===t.id){T=updated;display()}
 }
 actions.append(btn('取消',close,'outline'),btn('需要返工',()=>save('fail'),'outline'),btn('确认通过',()=>save('pass'),'primary'))
}
function deliveryReview(card,t){
 const h=t.harness
 if(!h)return
 const box=el('section','','runPlan')
 const tag=el('strong',h.route||'准备工程')
 box.append(tag)
 const work=h.work
 if(h.downloadPending)box.append(el('p','下载文件尚未核对。请检查成品，或指定 CSV 和完整的筛选范围后再次验收。','fine'))
 if(work){
  const timeline=el('div','','phases')
  for(const step of work.tasks){
   const node=el('span',step.phase,step.status)
   node.title=step.owner+' · '+step.goal
   timeline.append(node)
  }
  box.append(timeline,el('small','工程请求 '+t.count+' / '+work.limit+(work.base?'　·　变更 '+work.changed.length+' 个文件':'　·　未生成全项目指纹')+(work.resumed?'　·　已恢复验收':''),'fine'))
  if(work.packets?.length){
   const jobs=el('details')
   jobs.append(el('summary',(work.planner||'任务')+'分工 · '+work.packets.length+' 项'))
   for(const job of work.packets)jobs.append(el('p',job.owner+'　'+[job.file,job.goal,job.evidence].filter(Boolean).join(' · '),'fine'))
   if(work.changed.length)jobs.append(el('p','实际变化　'+work.changed.join('、'),'fine'))
   box.append(jobs)
  }
  if(work.evolution){
   const e=work.evolution,summary=el('section','','evolution')
   summary.append(el('strong','下载对账 · '+e.state))
   if(e.result)summary.append(el('p',(e.transferred?'已迁移到不同项目。':'')+'独立样例 '+e.result.total+' 项 · 仅数行漏检 '+e.result.baselineMisses+' 项 · 逐行核对漏检 '+e.result.misses+' 项 · 误报 '+e.result.falseAlarms+' 项'))
   box.append(summary)
  }
  for(const [i,run] of work.runs.entries()){
   const record=el('details','','journeyLog')
   record.open=i===work.runs.length-1
   const state=run.issues.length?run.issues.length+' 项需修复':run.pending.length?'待验':'通过'
   record.append(el('summary','第 '+(i+1)+' 轮体验 · '+state+'　'+run.revision.slice(0,8)))
   for(const line of [...run.issues,...run.pending])record.append(el('p',line,'bad'))
   for(const [j,v] of run.views.entries()){
    const row=el('div','','reviewRow')
    row.append(el('strong',v.width+' px'),el('small','加载 '+v.loadMs+' ms · '+v.actions.filter(x=>x.ok).length+'/'+v.actions.length+' 步 · 错误 '+v.errors.length,'fine'))
    if(v.shot)row.append(btn('查看截图',async()=>{
     const url=await rpc('journeyImage',{id:t.id,run:i,view:j})
     modal('第 '+(i+1)+' 轮 · '+v.width+' × '+v.height,true)
     const img=el('img','','savedFrame');img.src=url;img.alt='实际页面截图'
     body.append(img,el('p',v.review?.finding||'待看图'))
     for(const a of v.actions)body.append(el('div',(a.ok?'✓ ':'× ')+a.action+' '+a.target+' · '+a.ms+' ms'+(a.expected?' · 实测 '+a.actual+' / 预期 '+a.expected:''),'fine'))
    },'outline'))
    record.append(row)
    for(const a of v.actions)if(a.audit)record.append(el('p','CSV · '+a.audit.rows+' 行 · '+a.audit.message+' · '+a.digest.slice(0,10),a.audit.ok?'fine':'bad'))
    if(v.review)record.append(el('p',v.review.finding,'fine'))
   }
   box.append(record)
  }
  if(work.ready&&t.end&&!latest&&h.decision!=='accepted'&&work.plan){
   box.append(btn('继续验收',()=>{
    if($('question').value.trim())return notify('请先保存或发送现有草稿')
    draft('继续验收，核对当前版本和上次验收记录。')
   },'outline'))
  }
 }
 if(h.profile){
  const p=h.profile
  box.append(el('div',p.unavailable?'小测暂不可用，逐步复核':(p.cached?'复用小测':'本机小测')+' · 工具 '+(p.tool?'通过':'待验证')+' · 严格输出 '+(p.logic?'通过':'待验证')+' · '+p.ms+' ms','fine'))
 }
 if(h.attempts.length>1)box.append(el('div','独立复测 '+h.attempts.length+' 次 · '+(h.escalation||'已按反例返修'),'fine'))
 const details=el('details')
 details.append(el('summary','交付要求与执行记录'))
 for(const line of h.criteria)details.append(el('div',line))
 if(h.files.length)details.append(el('div','写入请求涉及 '+h.files.join('、'),'fine'))
 for(const [i,a] of h.attempts.entries())details.append(el('div','第 '+(i+1)+' 次复测 · '+(a.key||a.quality)+' · 第 '+(a.ms/1000).toFixed(1)+' 秒','fine'))
 for(const [i,r] of h.history.entries()){
  const row=el('div',experienceLabels[r.kind]+' · '+(r.result==='pass'?'通过':'返工')+' · '+r.note,'fine')
  if(r.frames)row.append(btn('查看截图',async()=>{
   const frames=await rpc('reviewFrames',{id:t.id,index:i})
   modal('留存截图 · '+r.note.slice(0,30),true)
   for(const url of frames){const pic=el('img','','savedFrame');pic.src=url;pic.alt='验收截图';body.append(pic)}
  },'outline'))
  details.append(row)
 }
 box.append(details)
 for(const [kind,label] of Object.entries(experienceLabels)){
  if(!h.needs[kind])continue
  const line=el('div','','reviewRow')
  const val=h.reviews[kind]
  line.append(el('span',label+' · '+(val==='pass'?'通过':val==='fail'?'需要返工':'待验收'),val==='fail'?'bad':''))
  if(t.end&&t.status==='answered')line.append(btn(val?'更新记录':'记录体验',()=>experienceReview(t,kind),'outline'))
  box.append(line)
 }
 if(h.decision==='blocked'&&!latest&&t.end)box.append(btn('准备返工',()=>{
  if($('question').value.trim())return notify('请先保存或发送现有草稿')
  const problems=Object.keys(h.reviews).filter(k=>h.reviews[k]==='fail').map(k=>experienceLabels[k]+' · '+h.notes[k])
  draft('请继续修复上轮未通过的项目，保持原范围，保留测试并复测。\n'+(problems.join('\n')||h.attempts.at(-1)?.key||'请先检查失败原因。'))
 },'outline'))
 card.append(box)
}
