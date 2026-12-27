// WebView2 end-to-end. Only injected under --verify --core-e2e.
window.addEventListener('DOMContentLoaded',async()=>{
 const out={checks:[],stages:[]},$=s=>document.querySelector(s),wait=ms=>new Promise(r=>setTimeout(r,ms)),api=window.rpc
 const check=(v,msg)=>{if(!v)throw Error(msg);out.checks.push(msg)}
 async function until(predicate,timeout=10000){
  const start=performance.now()
  while(!(await predicate())){
   if(performance.now()-start>timeout)throw Error(String(predicate)+' / '+$('#toast').textContent+' / '+$('#banner').innerText)
   await wait(45)
  }
 }
 const enter=()=>$('#question').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))
 try{
  await until(()=>$('#projectname').innerText==='文件名工具')
  const q=$('#question')
  q.focus()
  out.inputMs=Math.round(performance.now())
  check(!q.disabled&&document.activeElement===q,'input focus')
  window.chrome.webview.addEventListener('message',({data})=>{
   const stage=data.value?.connection?.stage
   if(stage&&out.stages.at(-1)!==stage)out.stages.push(stage)
  })
  const snapshot=async()=>(await api('hello')).connection
  if(!window.doLocal){
   await until(async()=>!!(await snapshot()).selection)
   const c=await snapshot()
   check(!c.owned&&c.capacity===524288,'attach external Q4')
   await api('shutdown').then(()=>{throw Error('external shutdown allowed')},e=>check(e.message.includes('外部模型'),'external stop refused'))
   $('#settings').click()
   await until(()=>$('#profile'))
   check(!$('#loadProfile'),'no foreign switch')
   await wait(180);await api('capture')
  }else{
   check(!(await snapshot()).owned,'no launch on boot')
   $('#new').click()
   q.value='hello';enter()
   await until(async()=>!(await api('hello')).busy&&$('#detail .answer')?.innerText.includes('你好'))
   check(!(await snapshot()).selection&&!out.stages.length,'greeting stays local')
   $('#new').click()
   $('#settings').click()
   await until(()=>$('#profile'))
   check($('#autoLoad').checked&&$('#profile').value.includes('dflash2-vision'),'default fast profile')
   out.profiles=$('#profile').options.length
   await wait(190);await api('captureDelivery')
   $('#close').click()
   const prompt='用中文回答一个常识问题，天空为什么是蓝的？一句话即可。'
   const baseline=new Set((await api('hello')).tasks.map(t=>t.id))
   q.value=prompt;q.dispatchEvent(new Event('input',{bubbles:true}));enter()
   await until(()=>out.stages.some(x=>x.includes('检查现有')),15000)
   const cancel=[...document.querySelectorAll('#banner button')].find(x=>x.textContent.includes('取消'))
   check(cancel,'cancel available');cancel.click()
   await until(async()=>!(await snapshot()).loading&&!$('#run').disabled,30000)
   check(q.value===prompt&&!(await snapshot()).owned&&!((await api('hello')).tasks.some(t=>t.question===prompt&&!baseline.has(t.id))),'cancel preserves draft without submit')
   const start=performance.now()
   enter()
   await until(async()=>!!(await snapshot()).selection,140000)
   out.loadMs=Math.round(performance.now()-start)
   const ready=await snapshot()
   check(ready.owned&&ready.capacity===524288,'managed Q4 ready')
   out.port=ready.port
   await until(async()=>!(await api('hello')).busy&&$('#detail .answer')?.innerText.length>4,60000)
   const list=(await api('hello')).tasks.filter(t=>t.question===prompt&&!baseline.has(t.id))
   check(list.length===1&&list[0].status==='answered','queued request answered once')
   out.replyMs=Math.round(performance.now()-start)
   out.answer=$('#detail .answer').innerText.slice(0,140)
   $('#settings').click()
   await until(()=>$('#profile'))
   check($('#loadProfile').disabled&&$('#dialogbody').innerText.includes('Agent 管理中'),'owned model controls')
   await wait(160);await api('capture')
   const cat=await api('library'),current=cat.items.find(x=>x.name===ready.managed)
   const matches=await api('matchModel',{path:current.modelPath})
   check(matches.includes(ready.managed),'validated model file')
   const target=cat.items.find(x=>matches.includes(x.name)&&x.preset==='seppia-dflash2')
   check(target,'compatible second profile')
   const pick=$('#profile')
   pick.value=target.name;pick.dispatchEvent(new Event('change'))
   $('#loadProfile').click()
   await until(()=>$('#dialogtitle').innerText.includes('切换本机模型'))
   $('#dialogactions .primary').click()
   await until(async()=>{const s=await snapshot();return !s.loading&&s.managed===target.name},80000)
   check((await snapshot()).owned,'confirmed profile switched')
   const restored=await api('loadProfile',{name:current.name,stamp:current.stamp})
   check(restored.owned&&restored.managed===current.name,'restore vision')
   $('#close').click()
   await api('shutdown')
   check(!(await snapshot()).owned&&!(await snapshot()).selection,'owned service stopped')
  }
  out.ok=true
 }catch(e){out.error=e.message;out.stack=e.stack}
 window.chrome.webview.postMessage({op:'done',id:910,args:out})
})
