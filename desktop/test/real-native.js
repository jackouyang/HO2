// Only injected by the isolated --verify --real-e2e desktop host.
window.addEventListener('DOMContentLoaded',async()=>{
 const $=s=>document.querySelector(s),api=window.rpc,out={checks:[]}
 const wait=n=>new Promise(r=>setTimeout(r,n))
 const check=(ok,msg)=>{if(!ok)throw Error(msg);out.checks.push(msg)}
 const until=async fn=>{
  const start=Date.now()
  while(!await fn()){
   if(Date.now()-start>55000)throw Error(String(fn)+' '+$('#toast').textContent+' '+$('#detail').innerText.slice(-280))
   await wait(100)
  }
 }
 try{
  await until(()=>$('#status').innerText.includes('已连接'))
  $('#computer').click()
  await until(()=>$('#computerGoal'))
  check(!$('.autoIntro').hidden&&$('.cuGrid .cuWindows').parentElement.hidden,'默认自动选择，无需选窗')
  $('.appExamples button').click()
  await wait(300)
  await api('capture')
  $('#close').click()
  const input=$('#question')
  input.value='把三地销量整理成电子表格，计算合计，再生成一份工作简报。上海 128，北京 96，广州 75。'
  input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))
  await until(async()=>{
   if($('dialog').open||$('#computerStep .primary'))throw Error('不应要求手工选窗或授权')
   const s=await api('hello')
   return !s.busy&&s.project.last
  })
  const t=await api('task',{id:(await api('hello')).project.last})
  Object.assign(out,{id:t.id,status:t.status,model:t.model,apps:t.app,actions:t.actions,approvals:t.approvals,evidence:t.evidence,ms:t.end-t.start,answer:t.answer})
  check(t.status==='answered'&&t.mode==='computer'&&t.autoApps,t.error||'直接按 Enter 执行')
  check(t.app==='Excel → Word'&&t.approvals===0,'独立选择 Excel 和 Word')
  check(t.documents.length===2&&t.evidence.endsWith(' 299')&&!t.answer.includes('300'),'两个交付件，Excel 合计 299')
  await wait(350)
  check($('#detail').innerText.includes('打开交付目录')&&$('#detail').innerText.includes('Brief.docx'),'交付入口')
  await api('captureDelivery')
  out.ok=true
 }catch(e){out.error=e.message}
 window.chrome.webview.postMessage({op:'done',id:942,args:out})
})
