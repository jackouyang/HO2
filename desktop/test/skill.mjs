import {root,health,models} from '../runtime.mjs'
import {ProjectFlow} from '../project-flow.mjs'
import {join} from 'node:path'
import {mkdtempSync,cpSync,writeFileSync,readFileSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const base=join(root,'../.qset-local')
mkdirSync(base,{recursive:true})
const data=mkdtempSync(join(base,'skill-trial-'))
console.log(data)
const path=join(data,'board')
cpSync(join(root,'demo-board'),path,{recursive:true})
writeFileSync(join(path,'test.ps1'),'if (-not (Test-Path -LiteralPath ./board.js -PathType Leaf)) { exit 1 }\nWrite-Output "BOARD SCRIPT OK"\nexit 0\n')
const flow=new ProjectFlow({data,send:()=>{},notify:(_,kind,msg)=>console.log(kind,msg),broadcast:()=>{}})
const port=8080,selection=(await models(port))[0]
const c={port,selection,dsh:true,capacity:(await health(port,selection)).capacity,context:8192,options:{maxTokens:4096,thinking:'none'}}
const p={path,id:'skill'}
const plan=flow.propose(p,c,{question:'请调用 skill 工具加载项目技能 board-review，根据它只读检查 board.js 和 board.test.js。使用 mcp__qset__verify 跑已授权的脚本，说明它验证了什么。只报告结论，禁止改动文件、运行 pwsh 工具或委派。'})
const ticket=flow.consume(p,c,{token:plan.token,approved:['pwsh -NoProfile -NonInteractive -File test.ps1']})
const t={model:selection},start=Date.now()
try{
 await flow.run(t,ticket,AbortSignal.timeout(120000),data)
 const report={model:selection,ms:Date.now()-start,quality:t.quality,records:t.records,verification:t.verification,error:t.error}
 console.log(JSON.stringify(report))
 assert.equal(t.quality,'passed')
 assert.match(t.verification[0].output,/BOARD SCRIPT OK/)
 for(const name of ['skill','read','mcp__qset__verify'])assert(t.records.some(r=>r.name===name&&r.status==='completed'),name)
 assert(!t.records.some(r=>['edit','write','pwsh'].includes(r.name)))
 for(const f of ['board.js','board.test.js'])assert.deepEqual(readFileSync(join(path,f)),readFileSync(join(root,'demo-board',f)))
 writeFileSync(join(data,'report.json'),JSON.stringify(report,null,2))
 console.log('PASS project skill + authorized PowerShell via MCP + verified read-only sample')
}finally{await flow.stop()}
