// --verify --library-e2e, opt-in 1.2 MB public fixture. Never touch user data.
window.addEventListener('DOMContentLoaded',async()=>{
 const $=s=>document.querySelector(s),api=window.rpc,out={checks:[]}
 const wait=n=>new Promise(r=>setTimeout(r,n))
 const until=async fn=>{
  const start=Date.now()
  while(!await fn()){
   if(Date.now()-start>25000)throw Error(String(fn)+' '+$('#toast').textContent+' '+$('#banner').innerText+' '+$('#dialogbody').innerText.slice(-250))
   await wait(120)
  }
 }
 const check=(ok,n)=>{if(!ok)throw Error(n);out.checks.push(n)}
 try{
  await until(()=>$('#projectname').innerText.length>0)
  await wait(850)
  const start=await api('hello')
  check(!start.connection.selection&&!start.connection.owned,'独立测试 · 没有连接其他服务')
  $('#settings').click()
  await until(()=>$('#profile'))
  ;[...document.querySelectorAll('#dialogbody button')].find(b=>b.textContent.includes('下载模型')).click()
  $('#sourceRepo').value='ggml-org/models'
  $('#dialogactions .primary').click()
  await until(()=>$('.ggufItem'))
  const item=[...document.querySelectorAll('.ggufItem')].find(n=>n.querySelector('strong').innerText==='tinyllamas/stories260K.gguf')
  check(item?.innerText.includes('1.1 MiB'),'选择指定小型权重')
  await wait(300)
  await api('capture')
  item.querySelector('button').click()
  await until(()=>$('#profile')?.value.startsWith('gguf:'))
  check($('#profile').value==='gguf:270cba1bd5109f42d03350f60406024560464db173c0e387d91f0426d3bd256d','校验下载并加入模型库')
  $('#loadProfile').click()
  await until(async()=> (await api('hello')).connection.managed?.startsWith('gguf:'))
  const active=(await api('hello')).connection
  check(active.backend==='llama.cpp'&&active.selection.startsWith('stories260K'),'通用运行时已加载')
  out.model=active.selection;out.capacity=active.capacity
  await wait(5300)
  check((await api('hello')).connection.capacity===active.capacity,'保持容量报告')
  await api('shutdown')
  check(!(await api('hello')).connection.owned,'仅停止本次启动的实例')
  out.ok=true
 }catch(e){out.error=e.message}
 window.chrome.webview.postMessage({op:'done',id:938,args:out})
})
