// --live is required. One public search and short local-model work only.
import {chromium} from '../bin/playwright-core/index.mjs'
import {mkdtempSync,writeFileSync,mkdirSync,readFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createInterface} from 'node:readline'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {portable} from '../portable.mjs'
if(process.argv.includes('--live'))await main()
async function main(){
 const base=resolve(import.meta.dirname,'..'),home=resolve(base,'../.qset-local')
 mkdirSync(home,{recursive:true})
 const data=mkdtempSync(join(home,'desk14-')),project=join(data,'docs')
 console.log(data)
 mkdirSync(project)
 writeFileSync(join(data,'state.json'),JSON.stringify({port:8080,autoLoad:false,projects:[{id:'qa',name:'Research',path:project}]}))
 process.env.TEMP=process.env.TMP=data
 const b=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking']})
 const proc=spawn(process.execPath,[join(base,'main.mjs')],{windowsHide:true,env:{...process.env,QSET_DATA:data},stdio:['pipe','pipe','inherit']})
 let mac
 try{
 const p=await b.newPage({viewport:{width:1280,height:830}}),errors=[]
 p.on('pageerror',e=>{console.log(e.message);errors.push(e.message)})
 p.setDefaultTimeout(8000)
 const post=m=>p.evaluate(data=>window.dispatchEvent(new CustomEvent('bridge',{detail:data})),m).catch(()=>{})
 createInterface({input:proc.stdout}).on('line',line=>{const m=JSON.parse(line);if(m.error)console.log(m.error);void post(m)})
 await p.exposeFunction('sendHost',m=>{
  if(['linksReady','copy'].includes(m.op)){void post({id:m.id,result:true});return}
  assert(!['advisorAsk','modelDownload','loadProfile','computerStart','engineeringStart'].includes(m.op)&&!m.args?.advisor)
  proc.stdin.write(JSON.stringify(m)+'\n')
 })
 await p.addInitScript(()=>{
  window.chrome??={}
  window.chrome.webview={postMessage:m=>window.sendHost(m),addEventListener:(_,fn)=>window.addEventListener('bridge',e=>fn({data:e.detail}))}
 })
 const snap=name=>p.screenshot({path:join(data,name+'.jpg'),quality:90})
 await p.goto(pathToFileURL(join(base,'ui/index.html')).href)
 await p.waitForFunction(()=>document.getElementById('projectname').textContent==='Research')
 await p.click('#researchDesk')
 const button=name=>p.getByRole('button',{name,exact:true}).first().click()
 await button('资源与额度')
 const profile=process.argv.includes('--v12')?'v12':'v8'
 await p.locator('.rdGrid select').first().selectOption(profile)
 await button('保存配置')
 await p.waitForSelector('.rdHead:has-text("'+(profile==='v12'?12:8)+' GB")')
 await button('技能与插件')
 await button('安装到当前项目')
 await p.waitForSelector('summary:has-text("证据表")')
 await snap('plugins')
 await button('新建研究')
 await p.fill('#researchTopic','Compare dense and lexical retrieval for multilingual information retrieval. Summarize only supported findings with citations.')
 await snap('research')
 await p.click('#rdSubmit')
 await p.waitForSelector('.rdJob')
 await snap('queue')
 await p.waitForFunction(()=>/已完成|查看报告|未完成/.test(document.querySelector('.rdJob')?.innerText),null,{timeout:130000})
 console.log(await p.locator('.rdJob').first().innerText())
 await button('查看报告')
 await snap('report')
 const state=JSON.parse(readFileSync(join(data,'research-v14.json')))
 const report=JSON.parse(readFileSync(join(data,'research/qa',state.jobs[0].id,'report.json')))
 console.log({meter:report.meter,audit:report.audit,searches:report.queries,screen:report.screening,retrieval:report.sources.retrieval,excerpt:report.answer.slice(0,260)})
 assert(report.sources.retrieval.indexed>0&&report.queries.length>=2&&report.audit.cited>0)
 mac=await portable({port:8080,data:join(data,'portable'),hw:{platform:'darwin',arch:'arm64',ramTotal:16*2**30,ramFree:10*2**30,gpuTotal:0,gpuFree:0,threads:8}})
 await p.goto(mac.link)
 await p.waitForSelector('.rdHead:has-text("Apple 16")')
 await p.setViewportSize({width:1024,height:760})
 await p.setInputFiles('input[type=file]',{name:'solar.md',mimeType:'text/plain',buffer:Buffer.from('The photovoltaic cells convert light into electricity. The production decreases at night.')})
 await p.waitForSelector('.rdMessage:has-text("solar.md")')
 await p.fill('#researchTopic','太阳能发电原理是什么？请用一句话回答并标注来源。')
 await p.click('#rdSubmit')
 await p.waitForSelector('.rdJob:has-text("查看报告")',{timeout:55000})
 await button('查看报告')
 await snap('portable')
 const job=mac.desk.list('portable').jobs[0]
 const r=mac.desk.act('portable',{action:'report',id:job.id})
 console.log(r.answer,r.sources.items[0]?.rank,r.meter)
 assert(r.sources.items[0]?.rank.vec===1&&r.sources.items[0]?.rank.lex===undefined&&r.audit.cited===1)
 assert.deepEqual(errors,[])
 console.log('PASS')
 }finally{
  if(mac)await mac.stop()
  await b.close();proc.stdin.end();if(proc.exitCode===null)await once(proc,'exit')
 }
}
