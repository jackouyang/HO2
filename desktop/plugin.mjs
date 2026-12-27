import {resolve,relative} from 'node:path'
import {existsSync} from 'node:fs'
import {check,evidence} from './checks.mjs'
import {safe,allowed,scan,nodeTest,protectedTest} from './workspace.mjs'
const {defineTool}=await import(process.env.DSH_TOOLS_URL)
export const name='qset-workbench'
export const inject=['tools']
export function apply(ctx){
 const root=process.cwd(),readonly=process.env.QSET_MODE!=='develop'
 ctx.tools.guard(exec=>{
  const a=exec.arguments,t=exec.name
  if(a.sandbox_permissions||a.justification)return 'Escalation disabled'
  if(process.env.QSET_SEARCH==='1'&&(t==='grep'||t==='glob')){
   if((a.path&&a.path!=='.')||typeof a.pattern!=='string'||a.pattern.length>220||/[\x00\r\n]/.test(a.pattern))return 'Path or tool denied'
   if(t==='glob'&&(/[:\\]/.test(a.pattern)||a.pattern.includes('..')||a.pattern.startsWith('/')))return 'Path or tool denied'
   return
  }
  if(t==='list_files'||(!readonly&&t==='run_tests'))return
  if(!['read','write','edit'].includes(t)||typeof a.file_path!=='string')return 'Path or tool denied'
  const file=relative(root,resolve(a.file_path)).replaceAll('\\','/')
  if(!allowed(file))return 'Path or tool denied'
  try{
   safe(root,file)
   if(t!=='read'&&(readonly||nodeTest(file)||protectedTest(file)&&existsSync(resolve('..','base',file))))return 'Path or tool denied'
  }catch{return 'Path or tool denied'}
 })
 const tool=(n,d,f)=>ctx.tools.register(defineTool({name:n,description:d,parameters:{},output:{schema:{type:'string'},render:(_,t)=>[{type:'text',text:t}]},async execute(){return f()}}))
 const nativeTests=process.env.QSET_NODE_TEST==='1'
 if(!readonly)tool('run_tests','Run checks and '+(nativeTests?'approved Node project tests and ':'')+'local *.qtest.js suites. No parameters.',()=>evidence(check(resolve('..'),{nativeTests})))
 tool('list_files','List relative project file paths. No parameters.',()=>scan(root).names.join('\n').slice(0,6000))
}
