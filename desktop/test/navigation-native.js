// Run as test/native.js in a disposable --verify installation.
window.addEventListener('DOMContentLoaded',async()=>{
 const r={checks:[]},$=s=>document.querySelector(s)
 const check=(v,msg)=>{if(!v)throw Error(msg);r.checks.push(msg)}
 const wait=async f=>{for(let i=0;i<110;i++){if(f())return;await new Promise(ok=>setTimeout(ok,100))}throw Error(String(f)+' '+document.body.innerText.slice(0,170))}
 try{
  await wait(()=>$('#teamDemo').dataset.target&&$('#projectname').innerText==='文件名工具')
  const input=$('#question'),b=$('#teamDemo')
  input.value='hello'
  input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))
  await wait(()=>$('#where').innerText.includes('hello')&&!b.disabled)
  const before=await rpc('hello')
  check(!!before.project.last,'local conversation')
  input.value='未发送的草稿'
  b.click()
  await wait(()=>$('#projectname').innerText==='迭代看板'&&b.innerText.includes('文件名工具'))
  check(!b.hidden&&b.offsetWidth>0&&b.innerText.includes('返回'),'visible return')
  check(!input.value,'separate drafts')
  await rpc('capture')
  input.value='看板草稿'
  b.click()
  await wait(()=>$('#projectname').innerText==='文件名工具'&&$('#where').innerText.includes('hello'))
  check(input.value==='未发送的草稿','draft restored')
  check((await rpc('hello')).project.last===before.project.last,'conversation restored')
  b.click()
  await wait(()=>$('#projectname').innerText==='迭代看板')
  check(input.value==='看板草稿','board draft restored')
  r.ok=true
 }catch(e){r.error=e.message}
 window.chrome.webview.postMessage({op:'done',id:910,args:r})
})
