// CLI for an isolated live acceptance run. Uses the shipping research queue unmodified.
import {ResearchDesk} from '../research-desk.mjs'
import {hardware} from '../gguf.mjs'
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {hash} from '../workspace.mjs'
if(process.argv[2]==='--live'){
 const topic=process.argv[3],port=Number(process.argv[4]||8080)
 if(!topic||!Number.isInteger(port)||port<1||port>65535)throw Error('Pass a public topic and local port')
 const models=(await (await fetch('http://127.0.0.1:'+port+'/v1/models',{redirect:'error'})).json()).data
 const selection=models.find(m=>!/(embed|rerank)/i.test(m.id))?.id
 if(!selection)throw Error('Local model unavailable')
 const home=resolve(import.meta.dirname,'../../.qset-local')
 mkdirSync(home,{recursive:true})
 const data=mkdtempSync(join(home,'fulltext-'))
 console.log(data)
 const hw=await hardware(),project='evaluation'
 let last=''
 const desk=new ResearchDesk({data,hw,connection:()=>({port,selection,capacity:8192}),emit:()=>{}})
 const job=desk.act(project,{action:'add',topic,kind:'fulltext',skill:'review',online:true,download:true}).jobs[0]
 const hashes=Object.fromEntries(['research-desk','fulltext','paper-access','discipline','review-writing','publication','hybrid-rag','scholar','workbench','intent','research','consumer'].map(f=>[f,hash(readFileSync(resolve(import.meta.dirname,'../'+f+'.mjs')))]))
 writeFileSync(join(data,'protocol.json'),JSON.stringify({topic,selection,project,job:job.id,at:new Date(),policy:desk.policy,hashes},null,2))
 desk.emit=()=>{if(job.step!==last)console.log(new Date().toISOString(),last=job.step)}
 await desk.tick()
 console.log(job.status,job.step,job.meter)
 if(job.status!=='done')process.exitCode=1
}
