// Only injected by --verify --engineering-e2e.
window.addEventListener('DOMContentLoaded',async()=>{
 const result={checks:[]}
 const get=s=>document.querySelector(s)
 const check=(ok,label)=>{if(!ok)throw Error(label);result.checks.push(label)}
 const wait=ms=>new Promise(ok=>setTimeout(ok,ms))
 const until=async(fn,ms=16000)=>{
  const start=Date.now()
  while(!await fn()){
   if(Date.now()-start>ms)throw Error('timeout '+fn+' '+document.body.innerText.slice(-320))
   await wait(160)
  }
 }
 try{
  const api=window.rpc
  await until(()=>get('#status').textContent.includes('Studio 已连接'))
  check(!(await api('hello')).engineering.live,'lazy startup')
  if(get('#projectname').textContent!=='迭代看板')get('#teamDemo').click()
  await until(()=>get('#projectname').textContent==='迭代看板')
  get('#new').click()
  await until(()=>get('#ideas button')?.textContent.includes('子代理'))
  await wait(450);await api('capture')
  get('#ideas button').click()
  get('#question').value+=' 本次只修复逻辑。看板界面由用户另行检查，保留画面验收项，无需制作界面或截图。不使用 pwsh。'
  get('#question').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))
  await until(()=>get('dialog[open] #confirmEngine'))
  check(get('#confirmEngine').disabled,'project trust required')
  check(get('.runPlan').textContent.includes('遮挡'),'visual criterion before start')
  check(!get('.checkChoice input').checked,'no implicit command consent')
  get('#close').click()
  check(!(await api('hello')).engineering.live&&get('#question').value,'decline preserves draft')
  get('#run').click()
  await until(()=>get('dialog[open] #confirmEngine'))
  get('.checkChoice input').click();get('#trustProject').click()
  check(!get('#confirmEngine').disabled,'select checks and trust')
  get('#confirmEngine').click()
  await until(()=>get('#detail .engineeringNote'))
  await until(()=>get('#detail .status')&&!get('#detail .status').innerText.includes('执行中'),190000)
  const state=await api('hello')
  const t=await api('task',{id:state.tasks[0].id})
  result.quality=t.quality;result.retro=t.retro;result.session=t.sessionId
  check(t.quality==='passed'&&t.verification[0].exit===0,'independent retest')
  check(t.harness?.decision==='pending'&&t.harness?.profile,'code pass does not pass visual review')
  check(t.records.some(x=>x.name==='mcp__qset__verify'),'local MCP tool')
  check(t.records.some(x=>x.name==='subagent'&&x.status==='completed'),'real delegation')
  check(!t.toolset.includes('web_fetch')&&!t.toolset.includes('web_search'),'local model tool policy')
  check(t.toolset.includes('pwsh')&&t.toolset.includes('subagent')&&t.toolset.includes('skill'),'native toolset')
  check(t.engine==='headless'&&t.sessionId,'bound native session')
  if(t.retro.advice.length){
   const last=[...document.querySelectorAll('.review details')].at(-1)
   last.open=true;last.querySelector('button').click()
   get('#dialogactions .primary').click()
   await until(()=>get('#panel textarea')?.value.includes(t.retro.advice[0]))
   check(true,'human-approved learning')
  }
  await wait(450);await api('captureDelivery')
  get('.reviewRow button').click()
  await until(()=>get('dialog[open] textarea'))
  // Synthetic two-frame test for the native file picker and localhost vision request.
  const fixtures=new DataTransfer()
  for(const [i,word] of ['LEFT','RIGHT'].entries()){
   const canvas=document.createElement('canvas')
   canvas.width=480;canvas.height=270
   const ctx=canvas.getContext('2d')
   ctx.fillStyle='#ffffff';ctx.fillRect(0,0,480,270)
   ctx.fillStyle=i?'#102d39':'#006d60';ctx.font='bold 48px Arial'
   ctx.fillText(word,i?290:20,140)
   fixtures.items.add(new File([await new Promise(done=>canvas.toBlob(done))],word+'.png',{type:'image/png'}))
  }
  const input=get('dialog input[type=file]')
  input.files=fixtures.files;input.dispatchEvent(new Event('change'))
  await until(()=>document.querySelectorAll('.framePair img').length===2)
  get('.framePair + button + button').click()
  await until(()=>get('.visualAdvice').textContent.includes('参考意见'),30000)
  check((await api('task',{id:t.id})).harness.decision==='pending','model feedback cannot approve screenshots')
  get('dialog textarea').value='测试记录 · 窄窗口遮挡任务名'
  get('#dialogactions .outline:nth-child(2)').click()
  await until(()=>get('.reviewRow')?.textContent.includes('需要返工'))
  check((await api('task',{id:t.id})).harness.decision==='blocked','manual rejection blocks acceptance')
  const stored=await api('reviewFrames',{id:t.id,index:0})
  check(stored.length===2&&stored[0]!==stored[1],'distinct stored frames')
  get('.reviewRow button').click()
  get('dialog textarea').value='模拟复核 · 记录已更新'
  get('#dialogactions .primary').click()
  await until(()=>get('.reviewRow')?.textContent.includes('通过'))
  const h=(await api('task',{id:t.id})).harness
  check(h.history.length===2&&h.decision==='accepted','review history retained')
  result.route=h.route;result.profile=h.profile;result.files=h.files
  get('#engine').click()
  await until(()=>get('dialog[open] #dialogactions .primary'))
  check(get('#dialogbody').innerText.includes('迭代看板'),'project info in Q-set')
  get('#dialogactions .primary').click()
  get('#stopEngine').click()
  await until(()=>get('dialog[open] #dialogactions .primary'))
  get('#dialogactions .primary').click()
  await until(()=>get('#stopEngine').hidden)
  check(!(await api('hello')).engineering.live,'close engine preserves Agent')
  result.ok=true
 }catch(e){result.error=e.message;result.stack=e.stack}
 window.chrome.webview.postMessage({op:'done',id:909,args:result})
})
