// Runs only in an isolated --verify process with two disposable native applications.
window.addEventListener('DOMContentLoaded',async()=>{
 const $=s=>document.querySelector(s),api=window.rpc,out={checks:[]}
 const wait=n=>new Promise(r=>setTimeout(r,n))
 const check=(ok,what)=>{if(!ok)throw Error(what);out.checks.push(what)}
 const until=async fn=>{
  const start=Date.now()
  while(!await fn()){
   if(Date.now()-start>23000)throw Error(String(fn)+' '+$('#toast').textContent+' '+$('.cuGrid .fine')?.innerText)
   await wait(80)
  }
 }
 try{
  await until(()=>$('#status').innerText.includes('已连接'))
  check($('.brand').textContent.includes('HO2 Agent'),'HO2 品牌')
  $('#computer').click()
  await until(()=>$('#computerPractice')&&!$('#computerPractice').disabled)
  $('#computerPractice').click()
  await until(()=>document.querySelectorAll('.cuPick').length===2&&!$('#startComputer').disabled)
  check($('.cuPick select').value==='read'&&$('.cuPick:last-child select').value==='write','来源只读、目标可操作')
  check($('.cuModes input:checked').value==='smart','默认智能确认')
  check(!/HO2-[\da-f]{6}/i.test($('#computerGoal').value),'需求不含随机领取码')
  await wait(350)
  await api('capture')
  $('#startComputer').click()
  await until(async()=>{
   const s=await api('hello')
   if($('#computerStep .primary'))throw Error('练习出现意外授权 '+$('#computerStep').innerText)
   return !s.busy&&s.project.last
  })
  const t=await api('task',{id:(await api('hello')).project.last})
  Object.assign(out,{model:t.model,status:t.status,evidence:t.evidence,actions:t.actions,automatic:t.automatic,approvals:t.approvals,ms:t.end-t.start})
  check(t.status==='answered'&&t.actions===2&&t.automatic===2&&t.approvals===0,'跨应用两步执行，无中途确认')
  check(/^已核对 HO2-[0-9A-F]{6}$/.test(t.evidence),'核对后回读')
  await wait(400)
  await api('captureDelivery')
  out.ok=true
  await wait(1600)
 }catch(e){out.error=e.message}
 window.chrome.webview.postMessage({op:'done',id:936,args:out})
})
