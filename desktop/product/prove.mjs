import {existsSync,mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {hash,save,ensure} from '../workspace.mjs'
const origin='http://127.0.0.1:41592/'
const browser=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync)
const testRules='Return only JSON array of 4-18 arrays. DSL: ["click","#id"], ["press","Escape"], ["hold","w",450], ["fire"], ["wait",300], ["visible","#id"], ["text","#id","substring"], ["fill","#id","value"], ["check","game.player.energy","<",100], ["shot","slug"]. check uses scalar path from window, comparisons = < > only. Max wait 1500 milliseconds per step. Use only existing selectors and known properties. Use at least one genuine action, then assert a user-visible outcome. Never use code. For strings use = only. Start on freshly loaded page.'
export function validateSteps(steps){
 ensure(Array.isArray(steps)&&steps.length>1&&steps.length<=48,'验收步骤数量无效')
 let acted=false,proven=false,total=0
 for(const step of steps){
  ensure(Array.isArray(step)&&step.length<=4&&JSON.stringify(step).length<=500,'验收步骤格式')
  const [op,a,b,c]=step
  ensure(['click','press','hold','fire','wait','visible','text','fill','check','shot','down','up','aim','release'].includes(op),'未知动作 '+op)
  if(['click','visible','text','fill'].includes(op))ensure(/^#[a-zA-Z][\w-]{0,70}$/.test(a),'使用实际元素 ID')
  if(['press','hold','up','down'].includes(op))ensure(/^(?:[a-zA-Z0-9]|Space|Enter|Escape|Shift|Control|Arrow(?:Left|Right|Up|Down))$/.test(a),'不支持的按键')
  if(['fill','text'].includes(op))ensure(typeof b==='string'&&(op==='fill'||b.trim()),'请提供文本')
  if(op==='hold'||op==='wait'){
   const n=op==='hold'?b:a
   ensure(Number.isInteger(n)&&n>=0&&n<=3000&&(total+=n)<=25000,'等待超出范围')
  }
  if(op==='shot')ensure(typeof a==='string'&&/^[a-z0-9-]{1,32}$/.test(a),'截图命名')
  if(op==='check')ensure(/^[a-zA-Z][\w]*(?:\.[\w]+){1,6}$/.test(a)&&!/constructor|__|prototype|document|storage|location|cookie/i.test(a)&&['=','<','>'].includes(b)&&(b==='='||typeof c==='number')&&['string','number','boolean'].includes(typeof c),'无效断言')
  if(['click','press','hold','fire','fill','down','aim'].includes(op))acted=true
  if(acted&&['text','visible','check'].includes(op))proven=true
 }
 ensure(proven,'操作后必须断言结果')
}
export async function authorChecks(team){
 const hints=team.design?.checkHint||''
 return team.json('测试工程师 · 编写用户旅程',testRules+'\n'+team.goal+'\n'+JSON.stringify(team.planData.journeys)+'\n'+hints+'\n'+team.source.slice(-7000),1150,validateSteps)
}
export async function withPage(html,signal,fn,{width=1280,height=720,software=false}={}){
 const {chromium}=await import('../bin/playwright-core/index.mjs')
 ensure(browser,'未找到 Chrome 或 Edge')
 signal.throwIfAborted()
 const b=await chromium.launch({headless:true,executablePath:browser,chromiumSandbox:true,args:['--disable-background-networking','--disable-sync','--disable-extensions','--disable-component-update','--no-first-run',...(software?['--enable-unsafe-swiftshader','--use-angle=swiftshader']:[])]})
 const close=()=>void b.close().catch(()=>{})
 signal.addEventListener('abort',close,{once:true})
 try{
  signal.throwIfAborted()
  const ctx=await b.newContext({viewport:{width,height},serviceWorkers:'block',offline:true,acceptDownloads:false})
  const issues=[]
  const bad=m=>{m=m.replace(/data:[^ ]{100,}/g,'data:…').slice(0,720);if(issues.length<12&&!issues.includes(m))issues.push(m)}
  let served=false
  await ctx.route('**/*',async r=>{
   if(r.request().url()===origin&&!served&&r.request().isNavigationRequest()){
    served=true
    return r.fulfill({body:html,contentType:'text/html;charset=utf-8',headers:{'Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline' data:; img-src data: blob:; style-src 'unsafe-inline'; media-src blob: data:; font-src data:; frame-src 'none'; base-uri 'none'; form-action 'none'"}})
   }
   bad('离线资源请求 '+r.request().url());return r.abort()
  })
  const page=await ctx.newPage()
  ctx.on('page',popup=>{bad('意外弹窗');void popup.close().catch(()=>{})})
  page.on('pageerror',e=>bad(String(e.stack||e.message)))
  page.on('console',m=>{if(m.type()==='error')bad(m.text())})
  page.setDefaultTimeout(4500)
  await page.goto(origin,{timeout:18000})
  await page.waitForTimeout(360)
  return await fn(page,issues)
 }finally{signal.removeEventListener('abort',close);await b.close()}
}
export async function prove(html,steps,dir,signal,opts){
 validateSteps(steps)
 mkdirSync(dir,{recursive:true})
 const run={sha256:hash(html),actions:[],issues:[],shots:[],passed:false}
 try{
  await withPage(html,signal,async(page,issues)=>{
   run.issues=issues
   const shot=async name=>{
    const data=await page.screenshot({type:'jpeg',quality:87})
    const file='view-'+run.shots.length+'-'+name+'.jpg'
    writeFileSync(join(dir,file),data)
    run.shots.push({file,digest:hash(data)})
   }
   await shot('start')
   // Observe urgent messages where the interaction happened. DOM visibility
   // alone accepts an error outside the current viewport or behind an overlay.
   const alerts=()=>page.evaluate(()=>[...document.querySelectorAll('[role="alert"]')]
    .filter(e=>e.getClientRects().length&&e.innerText.trim()).map(e=>{
     const r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+Math.min(r.height/2,20)
     const hit=document.elementFromPoint(x,y)
     return {text:e.innerText.trim().slice(0,160),top:Math.round(r.top),visible:!!hit&&e.contains(hit)}
    }))
   let previous=await alerts()
   for(const [op,a,b,c] of steps){
    signal.throwIfAborted()
    if(issues.length)break
    const item={op,a,b,c,ok:false}
    run.actions.push(item)
    switch(op){
     case 'click':await page.locator(a).click();break
     case 'fill':await page.fill(a,b);break
     case 'press':await page.keyboard.press(a);break
     case 'hold':await page.keyboard.down(a);await page.waitForTimeout(b);await page.keyboard.up(a);break
     case 'down':case 'up':await page.keyboard[op](a);break
     case 'fire':await page.mouse.click(450,300);break
     case 'aim':await page.mouse.down({button:'right'});break
     case 'release':await page.mouse.up({button:'right'});break
     case 'wait':await page.waitForTimeout(a);break
     case 'visible':await page.locator(a).waitFor({state:'visible'});break
     case 'text':item.actual=(await page.locator(a).innerText()).slice(0,500);ensure(item.actual.includes(b),'文本不符 '+a);break
     case 'check':{
      item.actual=await page.evaluate(k=>{
       const x=k.split('.').reduce((o,s)=>o?.[s],window)
       return ['boolean','number','string'].includes(typeof x)?x:null
      },a)
      ensure(item.actual!==null&&(b==='='?item.actual===c:b==='>'?item.actual>c:item.actual<c),a+' 实际 '+item.actual+'，预期 '+b+c)
      break
     }
     case 'shot':await shot(a);break
    }
    if(['click','press','fill','wait'].includes(op)){
     let current=await alerts()
     const missed=()=>current.find(e=>!e.visible&&!previous.some(old=>old.text===e.text))
     if(missed()){await page.waitForTimeout(450);current=await alerts()}
     const hidden=missed()
     if(hidden){
      item.alert=hidden
      await shot('alert')
      ensure(false,'新警告未在当前视口显示，顶部 '+hidden.top+'px，内容 '+hidden.text)
     }
     previous=current
    }
    item.ok=true
   }
   await page.waitForTimeout(180)
   await shot('finish')
   run.passed=!issues.length&&run.actions.length===steps.length&&run.actions.every(x=>x.ok)
  },opts)
 }catch(e){signal.throwIfAborted();run.passed=false;run.issues.push(e.message.slice(0,650))}
 save(join(dir,'result.json'),run)
 return run
}
