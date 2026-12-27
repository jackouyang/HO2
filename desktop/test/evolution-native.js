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
  await until(()=>/按需启动|Studio 已连接|本机模型已就绪/.test(get('#status').textContent))
  result.initial=(await api('hello')).connection.selection||'offline'
  check(!(await api('hello')).engineering.live,'lazy engine')
  if(window.doLocal){
   check(!!(await api('capability')).rule,'existing rule after restart')
   get('#project').click()
   await until(()=>get('dialog[open] .file'))
   Array.from(document.querySelectorAll('dialog[open] .file')).find(x=>x.textContent.includes('库存快照')).click()
   await until(()=>get('#projectname').textContent==='库存快照')
   get('#new').click()
   await until(()=>get('#ideas button')?.textContent.includes('开发库存报表'))
   get('#ideas button').click()
   check(!/csv/i.test(get('#question').value),'no CSV hint')
   get('#question').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))
   await until(()=>get('dialog[open] #confirmEngine'),90000)
  const engine=(await api('hello')).connection
  result.source=engine.managed||'shared';result.capacity=engine.capacity
   check(get('#autoJourney')?.checked&&get('#dialogbody').innerText.includes('复用跨项目规则'),'transferred check')
   get('#close').click()
   get('#settings').click()
   await until(()=>get('dialog[open] .advancedSettings'))
   const learning=[...document.querySelectorAll('.advancedSettings')].find(x=>x.innerText.includes('跨项目学习'))
   learning.open=true
   await until(()=>learning.querySelector('button'))
   learning.querySelector('button').click()
   await until(async()=>(await api('capability')).paused)
   check(!(await api('capability')).rule,'disabled')
   learning.open=true
   await until(()=>learning.querySelector('button')?.innerText.includes('重新开始'))
   learning.querySelector('button').click()
   await until(async()=>!(await api('capability')).paused)
   check(!(await api('capability')).rule,'no stale rule on enable')
   result.ok=true
   window.chrome.webview.postMessage({op:'done',id:910,args:result})
   return
  }
  if(get('#projectname').textContent!=='订单明细'){
   get('#project').click()
   await until(()=>get('dialog[open] .file'))
   Array.from(document.querySelectorAll('dialog[open] .file')).find(x=>x.textContent.includes('订单明细')).click()
  }
  await until(()=>get('#projectname').textContent==='订单明细')
  get('#new').click()
  await until(()=>get('#ideas button')?.textContent.includes('开发订单导出'))
  get('#ideas button').click()
  get('#question').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))
  await until(()=>get('dialog[open] #confirmEngine'),90000)
  const current=(await api('hello')).connection
  result.source=current.managed||'shared';result.capacity=current.capacity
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
  result.engineWindow=t.engineWindow
  check(t.engineWindow===Math.min(current.capacity,524288),'DSH receives reported context')
  await wait(300);await api('captureDelivery')
  check(t.quality==='passed'&&result.decision==='accepted','independent approval')
  check(get('.evolution')?.innerText.includes('下载对账'),'learning visible');check((await api('capability')).rule?.result?.misses===0,'persisted rule');check(get('.phases')?.children.length===5,'stage display')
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
