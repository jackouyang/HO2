// Driven by the isolated, loopback fixture. Never used for normal sessions.
window.addEventListener('DOMContentLoaded',async()=>{
 const api=window.rpc,$=s=>document.querySelector(s),wait=ms=>new Promise(r=>setTimeout(r,ms))
 const result={checks:[]}
 const check=(v,k)=>{if(!v)throw Error(k);result.checks.push(k)}
 const until=async fn=>{
  const start=Date.now()
  while(!await fn()){
   if(Date.now()-start>18000)throw Error(String(fn)+' '+document.body.innerText.slice(-440))
   await wait(70)
  }
 }
 try{
  await until(()=>$('#model').textContent==='stub-a')
  const state=await api('hello')
  check(!state.engineering.live&&state.project.name==='需求示例','启动时不加载工程')
  await until(()=>$('#detail .engineeringNote button'))
  check($('#detail .status').textContent.includes('未完成'),'旧版失败任务不显示交付成功')
  check(!$('#detail .shellNotice')&&$('#detail .trace .pastDiagnostic')?.textContent.includes('未保留明确原因')&&!$('#detail .trace').open,'旧版失败只在折叠记录中说明，不推测根因')
  check($('#detail .oldReply')&&!$('#detail .oldReply').open,'误导性的旧权限回复保留原文并折叠')
  $('#detail .oldReply summary').click()
  await wait(100)
  const answer=$('#detail .answer')
  answer.scrollIntoView({block:'center'})
  await wait(90)
  const node=document.createTreeWalker(answer,NodeFilter.SHOW_TEXT).nextNode()
  const range=document.createRange()
  range.setStart(node,1);range.setEnd(node,5)
  const selection=getSelection()
  selection.removeAllRanges();selection.addRange(range)
  const coords=range.getBoundingClientRect()
  const menu=await api('probeTextMenu',{x:Math.round(coords.left+6),y:Math.round(coords.top+coords.height/2)})
  result.selectionMenu=menu
  check(menu?.text===node.data.slice(1,5)&&menu.choices.join()==='copy','选中部分回答右键只显示复制')
  selection.removeAllRanges()
  const input=$('#question')
  input.value='这里只选其中一段';input.focus();input.setSelectionRange(0,5)
  const rect=input.getBoundingClientRect()
  const edit=await api('probeTextMenu',{x:Math.round(rect.left+28),y:Math.round(rect.top+25)})
  result.editMenu=edit
  check(edit?.choices.includes('copy')&&edit.choices.includes('cut'),'输入框右键可复制和剪切')
  input.value='';input.blur()
  $('#detail .engineeringNote button').click()
  await until(()=>$('#confirmEngine'))
  check($('#dialogbody').textContent.includes('brief.md')&&$('#confirmEngine').disabled,'沿用原始要求且需要确认')
  $('#close').click()
  check(!(await api('hello')).engineering.live,'取消接续不会执行')
  $('#new').click()
  await until(()=>!$('#welcome').hidden)
  $('#question').value='请按 brief.md 创建 result.txt'
  $('#question').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))
  await until(()=>$('dialog[open] #confirmEngine')&&$('#dialogbody').textContent.includes('result.txt'))
  $('#trustProject').click();$('#confirmEngine').click()
  await until(()=>$('#interaction input'))
  check($('#interaction legend').textContent.includes('颜色')&&$('#question').hidden,'原对话内提问')
  check($('#interaction input:checked')===null,'不预先代选')
  await wait(320);await api('capture')
  $('#interaction input[value="绿色"]').click()
  $('#interaction .primary').click()
  await until(()=>$('#interaction pre')?.textContent.includes('denied.txt')||$('#interaction').hidden&&!$('#run').textContent.includes('停止'))
  check($('#interaction pre')?.textContent.includes('danger-full-access'),'完整显示待授权操作和权限范围')
  $('#interaction .outline').click()
  await until(async()=>!(await api('hello')).busy)
  const s=await api('hello'),t=await api('task',{id:s.project.last})
  check(t.engine==='headless'&&t.status==='answered'&&t.harness.work.changed.includes('result.txt'),'原对话中读需求并完成文件变更')
  check(!$('#detail .shellNotice'),'拒绝真实授权时不显示沙箱初始化错误')
  check($('#interaction').hidden&&!$('#question').hidden,'恢复输入框')
  check(s.tasks.length===2&&t.records.filter(r=>r.name==='ask_user_question').length===2,'错误提问未产生新会话')
  await api('captureDelivery')
  await api('engineeringStop')
  result.ok=true
 }catch(e){result.error=e.message;result.stack=e.stack}
 window.chrome.webview.postMessage({op:'done',id:910,args:result})
})
