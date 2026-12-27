// Fault injection on a disposable copy of Q-set Agent. No access to user data is necessary.
import {join,relative} from 'node:path'
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,cpSync,readdirSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {root,models,health} from '../runtime.mjs'
import {hash} from '../workspace.mjs'
import {ProjectFlow} from '../project-flow.mjs'
const local=join(root,'../.qset-local')
mkdirSync(local,{recursive:true})
const data=mkdtempSync(join(local,'repository-trial-'))
const path=join(data,'project')
console.log(data)
cpSync(root,join(path,'desktop'),{recursive:true,filter:x=>!['acceptance','vendor','bin'].includes(relative(root,x))})
writeFileSync(join(path,'package.json'),JSON.stringify({private:true,scripts:{test:'node --test desktop/test/q4.mjs'}}))
const target='desktop/quality.mjs',file=join(path,target)
function test(){
 const p=spawnSync(process.execPath,['--test','desktop/test/q4.mjs'],{cwd:path,windowsHide:true,encoding:'utf8',timeout:30000})
 return {exit:p.status,pass:Number(p.stdout.match(/pass (\d+)/)?.[1]),fail:Number(p.stdout.match(/fail (\d+)/)?.[1])}
}
function snapshot(){
 const files=readdirSync(path,{recursive:true,withFileTypes:true}).filter(f=>f.isFile()).map(f=>join(f.parentPath,f.name))
 return Object.fromEntries(files.map(f=>[relative(path,f).replaceAll('\\','/'),hash(readFileSync(f))]))
}
const initial=test()
assert.equal(initial.exit,0)
writeFileSync(file,readFileSync(file,'utf8').replace('exit !== 0','exit < 0'))
const red=test()
assert.equal(red.exit,1)
const before=snapshot()
const flow=new ProjectFlow({data,send:()=>{},notify:(_,kind,msg)=>console.log(kind,msg),broadcast:()=>{}})
const port=8080,selection=(await models(port))[0]
const c={port,selection,dsh:true,capacity:(await health(port,selection)).capacity,context:8192,options:{maxTokens:8192,thinking:'none'}}
const p={id:'trial',path}
const plan=flow.propose(p,c,{question:'工程验收有回归，正数退出码会被判成功。请先用 mcp__qset__verify 复现，用搜索工具定位 qualityGate，最小修复源码，然后用 mcp__qset__verify 复测。禁止使用 pwsh，不能改测试、脚本或其他无关文件。'})
const ticket=flow.consume(p,c,{token:plan.token,approved:['npm test']})
const t={model:selection},start=Date.now()
try{
 await flow.run(t,ticket,AbortSignal.timeout(180000),data)
 const after=snapshot(),green=test()
 const changed=[...new Set([...Object.keys(before),...Object.keys(after)])].filter(k=>before[k]!==after[k])
 const report={model:selection,files:Object.keys(before).length,initial,red,green,changed,ms:Date.now()-start,checks:t.verification?.map(({label,exit,ms})=>({label,exit,ms})),quality:t.quality,records:t.records,error:t.error}
 writeFileSync(join(data,'report.json'),JSON.stringify(report,null,2))
 console.log(JSON.stringify(report))
 assert.equal(t.quality,'passed')
 assert.deepEqual(changed,[target])
 assert.deepEqual(initial,green)
 assert(t.records.some(x=>x.name==='mcp__qset__verify'&&x.status==='failed'))
 assert(t.records.some(x=>x.name==='mcp__qset__verify'&&x.status==='completed'))
 const {qualityGate}=await import(new URL('file:///'+file.replaceAll('\\','/')))
 for(const exit of [-1,0,1,2,42,127,255,999,null,'0'])assert.equal(qualityGate([{exit}],true),exit===0?'passed':'failed')
 console.log('PASS self-hosted repair and independent cases')
}finally{await flow.stop()}
