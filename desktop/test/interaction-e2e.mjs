import {local} from './loopback.mjs'
import {randomUUID} from 'node:crypto'
import {mkdirSync,writeFileSync,readFileSync,existsSync,renameSync} from 'node:fs'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {root} from '../runtime.mjs'
import {contract} from '../harness.mjs'

test('native single-conversation workflow',async t=>{
 const app=join(root,'..'),dir=join(app,'.qset-local','validation-v07')
 assert.match(dir,/^F:/i)
 if(existsSync(dir))renameSync(dir,dir+'-'+randomUUID())
 const path=join(dir,'需求示例'),last=randomUUID(),id=randomUUID()
 mkdirSync(path,{recursive:true})
 mkdirSync(join(dir,'runs',last),{recursive:true})
 writeFileSync(join(path,'brief.md'),'请按用户选定的颜色输出单个文本文件')
 const seen=[]
 const port=await local(t,b=>{
  seen.push(b)
  return [
   {name:'read',args:{file_path:'brief.md'}},
   {name:'ask_user_question',args:{questions:'invalid'}},
   {name:'ask_user_question',args:{questions:[{id:'color',question:'请选择要写入文件的颜色',options:[{label:'蓝色'},{label:'绿色'}]}]}},
   {name:'write',args:{file_path:'denied.txt',content:'denied',sandbox_permissions:'danger-full-access',justification:'模拟一次需要拒绝的额外权限请求'}},
   {name:'write',args:{file_path:'result.txt',content:'绿色'}}
  ][seen.length-1]||'已根据你的选择写入 result.txt。'
 },65536)
 writeFileSync(join(dir,'state.json'),JSON.stringify({projects:[{id,name:'需求示例',path,last,draft:'',memory:''}],port,context:65536,preferred:'stub-a',autoLoad:false}))
 const question='按 brief.md 创建颜色文件'
 const old={id:last,project:id,model:'stub-a',start:Date.now()-5000,end:Date.now()-4000,mode:'engineering',question,engine:'web',status:'answered',answer:'已读取需求。当时判断需要手动批准目录写入权限。',quality:'unchecked',records:[{name:'ask_user_question',status:'failed'}],events:[],files:[],harness:{...contract(question),work:{base:'x',revision:'x',tasks:[],runs:[],changed:[]},files:[],attempts:[],history:[],reviews:{},notes:{},decision:'pending'}}
 old.events.push({kind:'warn',text:'pwsh · Windows 沙箱拒绝写权限。请在原生工程中核对命令，切勿盲目提升权限。',ms:400})
 writeFileSync(join(dir,'runs',last,'meta.json'),JSON.stringify(old))
 const child=spawn(join(app,'HO2 Agent.exe'),['--verify','--interaction-e2e'],{cwd:app,windowsHide:true,stdio:'ignore'})
 const timer=setTimeout(()=>child.kill(),48000)
 try{await once(child,'exit')}finally{clearTimeout(timer)}
 const result=JSON.parse(readFileSync(join(dir,'native.json'),'utf8')).args
 console.log(result)
 assert(result.ok)
 assert.equal(seen.length,6)
 assert.equal(existsSync(join(path,'denied.txt')),false)
 assert.match(JSON.stringify(seen[3].messages.at(-1)),/绿色/)
 assert.equal(readFileSync(join(path,'result.txt'),'utf8'),'绿色')
})
