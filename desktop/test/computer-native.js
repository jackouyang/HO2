// Only the disposable WindowFixture created by computer-e2e.mjs is eligible.
window.addEventListener('DOMContentLoaded',async()=>{
 const $=s=>document.querySelector(s),api=window.rpc,report={checks:[]}
 const check=(ok,label)=>{if(!ok)throw Error(label);report.checks.push(label)}
 const wait=n=>new Promise(r=>setTimeout(r,n))
 const until=async fn=>{
  const start=Date.now()
  while(!await fn()){
   if(Date.now()-start>21000)throw Error(String(fn)+' '+$('#toast').textContent+' '+$('#detail')?.innerText.slice(-320))
   await wait(65)
  }
 }
 try{
  await until(()=>$('#status').innerText.includes('已连接'))
  const name=(await api('hello')).project.memory
  check(/^HO2 Window Lab \d+$/.test(name),'受控测试窗口')
  $('#question').value='操作电脑，在 Order code 中填写 HO2-147，点击 Confirm，再读出确认结果。'
  $('#computer').click()
  await until(()=>$('#cuManual'))
  $('#cuManual').click()
  await until(()=>[...document.querySelectorAll('.cuRow')].some(n=>n.title===name))
  const search=$('#dialogbody input[type=search]')
  search.value=name;search.dispatchEvent(new Event('input'))
  const row=$('.cuRow')
  check(row.title===name&&row.querySelector('small').innerText==='WindowFixture','明确选择应用')
  row.click()
  document.querySelector('.cuModes input[value=ask]').click()
  await wait(230)
  if(window.doLocal)$('#dialogbody input[type=checkbox]').click()
  await api('capture')
  $('#startComputer').click()
  await until(()=>$('#computerStep .primary'))
  const content=()=>$('#computerStep').innerText
  check(content().includes(name)&&content().includes('替换文本')&&content().includes('Order code')&&$('#computerStep pre').innerText==='HO2-147','首次确认完整文本')
  if(window.doLocal){
   check($('#computerStep .cuTarget'),'预览标记')
   $('#computerStep details').open=true
   await wait(250)
   const bounds=sel=>$(sel).getBoundingClientRect()
   check(bounds('#computerStep .primary').bottom<=bounds('#computerStep').bottom+1&&bounds('#computerStep .cuTarget').bottom<bounds('#computerStep .actions').top,'同时可见确认按钮和目标')
  }
  await api('captureDelivery')
  $('#computerStep .primary').click()
  await until(()=>$('#computerStep .primary')&&content().includes('点击'))
  check(content().includes(name)&&content().includes('Confirm'),'第二次确认按钮')
  $('#computerStep .primary').click()
  await until(async()=>!(await api('hello')).busy)
  const task=await api('task',{id:(await api('hello')).project.last})
  check(task.status==='answered'&&task.evidence==='Confirmed HO2-147'&&task.actions===2,'独立读回结果')
  report.model=task.model;report.evidence=task.evidence;report.ms=task.end-task.start;report.ok=true
 }catch(e){report.error=e.message}
 window.chrome.webview.postMessage({op:'done',id:935,args:report})
})
