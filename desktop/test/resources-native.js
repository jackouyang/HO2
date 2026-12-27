window.addEventListener('DOMContentLoaded',async()=>{
 const $=s=>document.querySelector(s),out={checks:[]}
 const wait=n=>new Promise(r=>setTimeout(r,n))
 const check=(ok,msg)=>{if(!ok)throw Error(msg);out.checks.push(msg)}
 const until=async fn=>{
  const start=Date.now()
  while(!fn()){
   if(Date.now()-start>8000)throw Error(String(fn)+' '+$('#dialogbody').innerText+' '+$('#toast').textContent)
   await wait(100)
  }
 }
 try{
  await until(()=>$('#question')?.value==='保留草稿')
  $('#resources').click()
  await until(()=>$('#resourceSync'))
  check(!$('#resourceOnline').checked,'默认离线')
  check($('.vaultRow').textContent.includes('替换占位文件'),'识别本地占位文件')
  await wait(250)
  await window.rpc('capture')
  $('#resourceSync').click()
  await until(()=>$('.vaultReceipt'))
  check($('.vaultReceipt').textContent.includes('写入 2 项')&&$('.vaultReceipt').textContent.includes('备份'),'同步与备份')
  await wait(250)
  await window.rpc('captureDelivery')
  $('#resourceSync').click()
  await until(()=>$('.vaultReceipt')?.textContent.includes('无需写入'))
  $('#close').click()
  check($('#question').value==='保留草稿','返回原对话并保持草稿')
  out.ok=true
 }catch(e){out.error=e.stack}
 window.chrome.webview.postMessage({op:'done',id:942,args:out})
})
