// Real desktop protocol, real local model: an empty folder becomes a playable single file. Takes a while.
// node test/forge-live.mjs ["request"] [timeout minutes]
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {mkdtempSync,mkdirSync,existsSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {root} from '../runtime.mjs'
import {hash} from '../workspace.mjs'
const local=join(root,'../.qset-local');mkdirSync(local,{recursive:true})
const data=mkdtempSync(join(local,'forge-trial-')),path=mkdtempSync(join(root,'../experiments/forge-demo-')) // projects may not live in the private data folder
writeFileSync(join(path,'需求.md'),'做一个小型 3D 第一人称打靶游戏。室内靶场，10 个会左右移动的靶子，鼠标瞄准射击，R 换弹，60 秒倒计时，显示分数，时间到显示成绩并能重新开始。')
const p=spawn(process.execPath,[join(root,'main.mjs')],{windowsHide:true,env:{...process.env,QSET_DATA:data},stdio:['pipe','pipe','inherit']})
let seq=0,finish;const pending=new Map()
createInterface({input:p.stdout}).on('line',line=>{
 const m=JSON.parse(line)
 if(m.event==='task'){if(m.value.end)finish?.(m.value);else console.log(new Date().toISOString().slice(11,19),m.value.events.at(-1)?.text||m.value.status)}
 pending.get(m.id)?.(m)
})
const call=(op,args={})=>new Promise((ok,no)=>{const id=++seq;pending.set(id,m=>{pending.delete(id);m.error?no(Error(m.error)):ok(m.result)});p.stdin.write(JSON.stringify({op,args,id})+'\n')})
try{
 await call('hello');await call('switch',{path});assert((await call('connect')).selection)
 const question=process.argv[2]||'按 需求.md 开发这个游戏'
 const plan=await call('prepare',{question});assert.equal(plan.forge,true);assert.equal(plan.product,true)
 const done=new Promise((ok,no)=>{finish=ok;setTimeout(()=>no(Error('timeout')),(+process.argv[3]||60)*60000).unref()})
 await call('engineeringStart',{token:plan.token,approved:[],resourceMode:'offline',product:true})
 const t=await done
 console.log(JSON.stringify({status:t.status,quality:t.quality,error:t.error,count:t.count,minutes:((t.end-t.start)/60000).toFixed(1),product:t.product,delivery:t.delivery},null,1))
 assert.equal(t.status,'answered');assert(existsSync(join(t.delivery,'index.html')))
 assert.equal(hash(readFileSync(join(t.delivery,'index.html'))),t.product.sha256)
 console.log('PASS desktop request → plan → build → repair → single file')
}finally{p.stdin.end();await Promise.race([once(p,'exit'),new Promise(r=>setTimeout(r,5000))]);if(p.exitCode===null)p.kill()}
