// WebView2 integration on an isolated --verify profile only.
window.addEventListener('DOMContentLoaded',async()=>{
 const result={checks:[]},api=window.rpc,get=s=>document.querySelector(s)
 const check=(v,label)=>{if(!v)throw Error(label);result.checks.push(label)}
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
 async function until(f,max=18000){
  const start=Date.now()
  while(!await f()){
   if(Date.now()-start>max)throw Error(String(f)+' · '+document.body.innerText.slice(-220))
   await wait(150)
  }
 }
 try{
  await until(()=>get('#status').textContent.includes('Studio 已连接'))
  check(!(await api('hello')).engineering.live,'lazy engine')
  if(get('#projectname').textContent!=='入账工作台'){
   get('#project').click()
   await until(()=>get('dialog[open] .file'))
   Array.from(document.querySelectorAll('dialog[open] .file')).find(x=>x.textContent.includes('入账工作台')).click()
  }
  await until(()=>get('#projectname').textContent==='入账工作台')
  get('#new').click()
  await until(()=>get('#ideas button')?.textContent.includes('自动验收'))
  get('#ideas button').click()
  get('#question').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))
  await until(()=>get('dialog[open] #confirmEngine'))
  check(get('#confirmEngine').disabled,'trust required')
  check(get('#autoJourney')?.checked,'scenario discovered')
  get('.checkChoice input').click()
  get('#retryOnce').click()
  get('#trustProject').click()
  get('#confirmEngine').click()
  await until(()=>get('#detail .engineeringNote'))
  await until(()=>get('#detail .status')&&!get('#detail .status').innerText.includes('执行中'),290000)
  const t=await api('task',{id:(await api('hello')).tasks[0].id})
  result.decision=t.harness?.decision;result.error=t.error;result.requests=t.count
  await wait(300);await api('captureDelivery')
  check(t.quality==='passed'&&result.decision==='accepted','independent approval')
  check(get('.phases')?.children.length===5,'stage display')
  const shots=document.querySelectorAll('.journeyLog .reviewRow button')
  check(shots.length>=2,'screenshot actions')
  shots[shots.length-1].click()
  await until(()=>get('dialog[open] img')?.naturalWidth===390)
  await api('capture')
  check(true,'verified narrow screenshot')
  result.ok=true
 }catch(e){result.error=e.message;result.stack=e.stack}
 window.chrome.webview.postMessage({op:'done',id:910,args:result})
})
