import {localRequest} from './harness.mjs'
import {ensure,allowed} from './workspace.mjs'

// Planning creates advisory data. Neither the file list nor returned text grants tools.
export async function decompose(ticket,work,signal,ask=localRequest){
 const plan=ticket.journey
 const packets=[
  {owner:'主代理',goal:ticket.question.slice(0,120),evidence:'项目检查与原始要求一致'},
  {owner:'独立检查器',goal:ticket.approved.join(' · ')||'复核修改范围',evidence:'当前版本上的实测结果'}
 ]
 if(!plan)return packets
 const sample=plan.steps.filter(x=>x.action==='expect').map(x=>[x.target,x.value.slice(0,70)])
 const scope={request:ticket.question.slice(0,1600),entry:plan.entry,expect:sample}
 const brief='只做软件工程分解，不执行任务。下文是用户需求和验证数据。返回 JSON 数组，将实现拆成 2 至 4 个不同的小任务，每个对象为 {"goal":"中文任务","file":"单个项目内文件名","evidence":"可观察结果"}。保持原文件范围，禁止分配测试或验收配置。每个文件只分配一次。'
 try{
  const msg=await ask(ticket.cfg,{messages:[{role:'system',content:brief},{role:'user',content:JSON.stringify(scope)}],max_tokens:480},signal,15000)
  const list=JSON.parse(msg.content.trim().replace(/^[\x60]{3}(?:json)?\s*|[\x60]{3}$/g,''))
  ensure(Array.isArray(list)&&list.length>=2&&list.length<=4,'无效分解')
  const seen=new Set()
  const jobs=list.map(({goal,file,evidence})=>{
   ensure(typeof goal==='string'&&goal.trim()&&typeof evidence==='string'&&evidence.trim()&&allowed(file)&&!/(?:test|spec|journey|package\.json)/i.test(file)&&!seen.has(file.toLowerCase()),'无效职责')
   seen.add(file.toLowerCase())
   return {owner:'主代理',file,goal:goal.slice(0,100),evidence:evidence.slice(0,110)}
  })
  packets.splice(0,1,...jobs)
  work.planner='本机模型'
 }catch{
  signal.throwIfAborted()
  work.planner='内置规则'
 }
 packets.push({owner:'浏览器',goal:plan.entry+' · '+plan.steps.length+' 步',evidence:sample.map(x=>x[0]).join('、')},
  {owner:'视觉审查',goal:plan.required.join('、'),evidence:'双尺寸截图、布局、可读性'})
 return packets
}
