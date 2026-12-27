// Small local stdio MCP server. No package installation and no writable configuration from the project.
import {createInterface} from 'node:readline'
import {runCheck,verifyGrant} from './project-check.mjs'
const allowed=JSON.parse(process.env.QSET_CHECKS)
const root=process.env.QSET_PROJECT
const env={...process.env}
delete env.QSET_GRANT;delete env.QSET_PROJECT;delete env.QSET_CHECKS
const send=(id,r)=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,...r})+'\n')
let busy
const input=createInterface({input:process.stdin})
input.on('close',()=>busy?.ctrl.abort())
input.on('line',async line=>{
 let id
 try{
  const m=JSON.parse(line);id=m.id
  if(m.method==='notifications/cancelled'&&m.params?.requestId===busy?.id)busy?.ctrl.abort()
  if(id==null)return
  let result
  if(m.method==='initialize')result={protocolVersion:m.params.protocolVersion,serverInfo:{name:'Q-set Checks',version:'0.3.0'},capabilities:{tools:{}}}
  else if(m.method==='ping')result={}
  else if(m.method==='tools/list')result={tools:[{name:'verify',description:'Run approved project verification in the working directory: '+allowed.join(', ')+'. No arguments. Prefer this for tests. Report exit code and failure.',inputSchema:{type:'object',properties:{},additionalProperties:false}}]}
  else if(m.method==='tools/call'&&m.params?.name==='verify'&&!Object.keys(m.params.arguments||{}).length){
   if(busy)throw Error('已有检查在运行')
   const ctrl=new AbortController()
   busy={id,ctrl}
   try{
    const steps=[]
    for(const label of allowed){
     verifyGrant(root,process.env.QSET_GRANT)
     steps.push(await runCheck(root,label,env,ctrl.signal))
     verifyGrant(root,process.env.QSET_GRANT)
    }
    const isError=!steps.length||steps.some(s=>s.exit!==0||s.timeout||s.aborted)
    result={isError,content:[{type:'text',text:steps.map(s=>s.label+' exit '+s.exit+'\n'+s.output).join('\n').slice(-14000)}]}
   }finally{busy=null}
  }else return send(id,{error:{code:-32601,message:'Unknown project check'}})
  send(id,{result})
 }catch(e){if(id!=null)send(id,{error:{code:-32603,message:String(e.message).slice(0,300)}})}
})
