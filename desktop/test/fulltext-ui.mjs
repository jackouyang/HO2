// Exercise the portable UI against an isolated copy of a completed local report.
import {chromium} from '../bin/playwright-core/index.mjs'
import {portable} from '../portable.mjs'
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync} from 'node:fs'
import {join,resolve,dirname} from 'node:path'
import assert from 'node:assert/strict'
if(process.argv[2]){
 const home=resolve(import.meta.dirname,'../../.qset-local')
 const data=mkdtempSync(join(home,'reader15-'))
 const report=JSON.parse(readFileSync(process.argv[2],'utf8'))
 const job={project:'portable',id:'proof',kind:'fulltext',topic:report.topic,status:'done',skill:{name:'Review'},model:report.model,due:Date.now(),step:'已完成',meter:report.meter}
 const out=join(data,'research/portable/proof')
 mkdirSync(out,{recursive:true})
 writeFileSync(join(out,'report.json'),JSON.stringify(report))
 for(const file of report.files||[])writeFileSync(join(out,file),readFileSync(join(dirname(process.argv[2]),file)))
 const server=await portable({port:1,data})
 server.desk.db.jobs.push(job)
 const b=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking']})
 try{
  for(const width of [1152,390]){
   const p=await b.newPage({viewport:{width,height:834}})
   p.setDefaultTimeout(6000)
   const errors=[]
   p.on('pageerror',e=>errors.push(e.message))
   await p.goto(server.link)
   await p.locator('.rdGrid select').first().selectOption('fulltext')
   await p.locator('#rdSubmit').filter({hasText:'允许检索并下载开放全文'}).waitFor()
   assert(await p.locator('.rdGrid select').last().isDisabled())
   await p.screenshot({path:join(data,'new-'+width+'.png')})
   await p.getByRole('button',{name:'任务与报告'}).click()
   await p.getByRole('button',{name:'查看报告'}).click()
   await p.locator('.rdCite').first().waitFor()
   for(const file of report.files||[]){
    const download=p.waitForEvent('download')
    const label=file==='report.bib'?'BibTeX':file.split('.').pop().toUpperCase()
    await p.getByRole('button',{name:'下载 '+label,exact:true}).click()
    const d=await download
    assert.equal(d.suggestedFilename(),file)
    assert(readFileSync(await d.path()).equals(readFileSync(join(out,file))))
   }
   await p.screenshot({path:join(data,'report-'+width+'.png')})
   for(const i of report.audit.ids){
    await p.getByRole('button',{name:'['+i+']',exact:true}).first().click()
    const row=p.locator('details[data-evidence="'+i+'"][open]')
    assert((await row.innerText()).includes(report.sources.items.find(x=>x.id===i).doi))
   }
   assert((await p.evaluate(()=>document.documentElement.scrollWidth))<=width)
   assert.deepEqual(errors,[])
   await p.close()
  }
  console.log('PASS',data,report.audit.cited)
 }finally{await b.close();await server.stop()}
}
