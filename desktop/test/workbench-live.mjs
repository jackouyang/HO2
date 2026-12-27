// Explicit opt-in only. One public index query and one short generation on the user's running server.
import {chromium} from '../bin/playwright-core/index.mjs'
import {mkdtempSync,writeFileSync,mkdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {root} from '../runtime.mjs'
import {pathToFileURL} from 'node:url'
if(process.argv.includes('--live'))await main()
async function main(){
 const parent=resolve(root,'../.qset-local')
 mkdirSync(parent,{recursive:true})
 const dir=mkdtempSync(join(parent,'research-qa-')),project=join(dir,'demo')
 console.log(dir)
 mkdirSync(project)
 writeFileSync(join(project,'plan.md'),'Battery research: compare reliability.','utf8')
 writeFileSync(join(dir,'state.json'),JSON.stringify({projects:[{id:'test',name:'研究示例',path:project}],port:8080,autoLoad:false,options:{thinking:'none',maxTokens:450}}))
 process.env.TEMP=process.env.TMP=dir
 const b=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking']})
 const proc=spawn(process.execPath,[join(root,'main.mjs')],{windowsHide:true,env:{...process.env,QSET_DATA:dir},stdio:['pipe','pipe','inherit']})
 try{
 const p=await b.newPage({viewport:{width:1320,height:870}}),errors=[]
 p.on('pageerror',e=>{console.log('page error',e.message);errors.push(e.message)})
 p.setDefaultTimeout(8500)
 const send=m=>p.evaluate(data=>window.dispatchEvent(new CustomEvent('bridge',{detail:data})),m).catch(()=>{})
 createInterface({input:proc.stdout}).on('line',line=>{
  const msg=JSON.parse(line)
  if(msg.error)console.log('rpc error',msg.error)
  if(msg.event==='task'&&msg.value.end){
   const t=msg.value
   console.log(t.workspaceMode,t.status,t.model,t.answer?.slice(0,320),t.error,t.usage)
   writeFileSync(join(dir,t.workspaceMode+'.json'),JSON.stringify(t,null,2))
  }
  void send(msg)
 })
 await p.exposeFunction('requestHost',m=>{
  if(m.op==='linksReady'||m.op==='copy'){void send({id:m.id,result:true});return}
  if(['advisorAsk','modelDownload','loadProfile','computerStart','engineeringStart'].includes(m.op))throw Error('disallowed smoke operation')
  proc.stdin.write(JSON.stringify(m)+'\n')
 })
 await p.addInitScript(()=>{
  window.chrome??={}
  window.chrome.webview={postMessage:m=>window.requestHost(m),addEventListener:(_,fn)=>window.addEventListener('bridge',e=>fn({data:e.detail}))}
 })
 const snap=async label=>p.screenshot({path:join(dir,label+'.jpg'),quality:85})
 await p.goto(pathToFileURL(join(root,'ui/index.html')).href)
 await p.waitForFunction(()=>document.getElementById('projectname').textContent==='研究示例')
 await snap('home')
 await p.click('#scholar')
 await p.fill('#litQuery','retrieval augmented generation for large language models survey')
 await p.click('#litGo')
 await p.waitForSelector('.wbPaper',{timeout:20000})
 await snap('search')
 await p.locator('.wbPaper input').first().check()
 await p.locator('.wbPaper input').nth(1).check()
 await p.locator('#dialogactions button').first().click()
 await p.getByText('总结所选 · 2').waitFor()
 await snap('saved')
 await p.getByText('总结所选 · 2').click()
 await p.fill('#question','请用中文在 180 字以内比较两篇文献摘要。每项发现单独标注编号，说明局限。')
 await p.click('#run')
 await p.waitForSelector('#detail .wbSources',{timeout:110000})
 await p.click('#detail .wbSources summary')
 await snap('answer')
 assert.equal(await p.locator('.wbSources article').count()>=2,true)
 assert.match(await p.locator('#detail').innerText(),/\[[12]\]/)
 await p.getByText('从此处分支').last().click()
 await p.waitForSelector('.wbLabel:text("分支副本")')
 await p.click('#workspaceMode');await p.click('[data-mode=search]')
 await p.fill('#question','battery');await p.click('#run')
 await p.waitForSelector('.wbSources article:has-text("Battery research")')
 await p.click('#toolbox');await p.getByText('模型推荐',{exact:true}).click()
 await p.getByText('社区 · Uncensored',{exact:true}).click()
 await p.waitForSelector('.wbModels .wbRow')
 await snap('models')
 await p.click('.wbModels .wbRow button')
 await p.waitForSelector('.ggufItem',{timeout:20000})
 await p.click('#close')
 await p.click('#advisors');await p.waitForSelector('#dialogbody .fine:has-text("登录")')
 await snap('advisor');await p.click('#close')
 await p.setViewportSize({width:1024,height:720})
 await snap('compact')
 assert.deepEqual(errors,[])
 console.log('OK')
 }finally{
  await b.close();proc.stdin.end();if(proc.exitCode===null)await once(proc,'exit')
 }
}
