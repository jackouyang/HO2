// Isolated desktop test. The --verify host redirects clipboard and save calls into F:.
window.addEventListener('DOMContentLoaded',async()=>{
 const result={checks:[]}
 const get=s=>document.querySelector(s),pause=ms=>new Promise(ok=>setTimeout(ok,ms))
 const check=(v,label)=>{if(!v)throw Error(label);result.checks.push(label)}
 async function until(fn){
  const start=Date.now()
  while(!fn()){
   if(Date.now()-start>16000)throw Error('timeout '+fn+' '+get('#toast').textContent)
   await pause(100)
  }
 }
 const opt=key=>get('[data-action="'+key+'"]')
 const open=(x=120,y=344)=>{
  get('[data-thread="22222222-2222-4222-8222-222222222222"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:x,clientY:y}))
 }
 try{
  await until(()=>get('#detail').textContent.includes('FIRST ACTIVE'))
  check(get('#recent .current').textContent.includes('当前对话'),'cold launch resolves first conversation')
  const input=get('#question')
  input.value='未发送的草稿';input.dispatchEvent(new Event('input'))
  open(innerWidth-2,innerHeight-3);opt('export').click()
  check([...document.querySelectorAll('.threadMenu')].every(el=>{const r=el.getBoundingClientRect();return r.x>=0&&r.y>=0&&r.right<=innerWidth&&r.bottom<=innerHeight}),'menus stay in viewport')
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))
  check(!get('#conversationMenu'),'escape closes menus')
  open();opt('rename').click()
  const title=get('dialog[open] input');title.value='团队评审与回归测试';title.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}))
  await until(()=>!get('dialog[open]')&&get('#recent').textContent.includes('团队评审与回归测试'))
  check(get('#where').textContent==='当前对话'&&input.value==='未发送的草稿','rename preserves selection and draft')
  for(const [kind,ext] of [['markdown','md'],['latex','tex'],['pdf','pdf']]){
   open();opt('export').click()
   if(kind==='markdown'){await pause(300);await window.rpc('capture')}
   opt('export-'+kind).click()
   await until(()=>get('#toast').textContent.endsWith('test-export.'+ext))
   check(get('#where').textContent==='当前对话','export '+ext+' preserves selection')
  }
  for(const [kind,text] of [['path','已复制工作目录'],['markdown','已复制整段'],['url','已复制对话链接']]){
   open();opt('copy').click()
   if(kind==='path'){await pause(300);await window.rpc('captureDelivery')}
   opt('copy-'+kind).click()
   await until(()=>get('#toast').textContent.includes(text))
   check(true,'copy '+kind)
  }
  await until(()=>get('#where').textContent==='团队评审与回归测试')
  check(get('#detail').textContent.includes('FINAL TURN')&&get('#detail').textContent.includes('ROOT TURN'),'warm launch resolves latest turn')
  check(input.value==='未发送的草稿','link preserves draft')
  input.value=''
  const data=new DataTransfer()
  data.setData('text/plain','qset-agent://thread/33333333-3333-4333-8333-333333333333')
  input.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}))
  await until(()=>get('#detail').textContent.includes('FIRST ACTIVE'))
  check(true,'paste local link')
  result.ok=true
 }catch(e){result.error=e.message;result.stack=e.stack}
 window.chrome.webview.postMessage({op:'done',id:908,args:result})
})
