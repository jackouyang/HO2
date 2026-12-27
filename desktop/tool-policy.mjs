// Do not retain state across sessions. Re-evaluate from the current request only.
export function repeatedPoll(messages=[]){
 let previous='',count=0
 for(let i=messages.length-1;i>=0;i--){
  const m=messages[i]
  if(m.role==='tool')continue
  if(m.role!=='assistant'||m.tool_calls?.length!==1)break
  const name=m.tool_calls[0].function?.name
  if(!['list_agents','job_list'].includes(name)||previous&&name!==previous)break
  previous=name
  if(++count>=3)return name
 }
 return ''
}
// The shell failed during setup. This says nothing about a project's file tools.
export const sandboxSetupFailed=text=>typeof text==='string'&&/^(?:Error:\s*)?SetNamedSecurityInfoW failed \(Win32 5\): grantWrite(?:\(|$)/.test(text.trim())
const setupHint='HO2 诊断：PowerShell 沙箱初始化失败，命令未执行。此错误不能证明目录不可写，也没有发起授权请求。列目录可用 glob。仅在原授权范围内使用 read、write、edit，无需改 ACL。不要绕过拒绝或要求用户提权。'

// Only inspect the current request. A real edit, a different action, or new
// user input starts another opportunity to verify the project.
export function stalledChecks(messages=[],failed=[]){
 let checks=0
 const results=[]
 for(let i=messages.length-1;i>=0;i--){
  const m=messages[i]
  if(m.role==='tool'){results.push(m);continue}
  if(m.role!=='assistant'||!m.tool_calls?.length)break
  for(const r of results){
   const calls=m.tool_calls
   const call=r.tool_call_id?calls.find(c=>c.id===r.tool_call_id):calls.length===1?calls[0]:null
   if(call?.function?.name!=='pwsh')continue
   const text=Array.isArray(r.content)?r.content.find(c=>c.type==='text')?.text:r.content
   if(sandboxSetupFailed(text))failed.push(r)
  }
  results.length=0
  const names=m.tool_calls.map(c=>c.function?.name)
  if(names.some(n=>!['pwsh','mcp__qset__verify'].includes(n)))break
  checks+=names.filter(n=>n==='mcp__qset__verify').length
 }
 return [...(failed.length?['pwsh']:[]),...(checks>=2?['mcp__qset__verify']:[])]
}
// Fallback if a model continues emitting unavailable tools, or if the
// provider re-formats tool history. Track each session independently.
export function excessiveRetry(window,name,problem){
 if(!['pwsh','mcp__qset__verify','list_agents','job_list'].includes(name)){
  window.length=0
  return false
 }
 window.push({name,denied:name==='pwsh'&&sandboxSetupFailed(problem)})
 if(window.length>12)window.shift()
 return window.filter(x=>x.denied).length>=3||
  window.filter(x=>x.name==='mcp__qset__verify').length>=6||
  window.length===12&&window.every(x=>x.name==='list_agents'||x.name==='job_list')
}
export function localTools(data){
 if(!Array.isArray(data.tools))return ''
 const paused=repeatedPoll(data.messages)
 const failed=[],stalled=stalledChecks(data.messages,failed)
 // Only the outbound model request is annotated. Preserve the original trace.
 for(const m of failed){
  if(Array.isArray(m.content)){
   if(!m.content.some(c=>c.text===setupHint))m.content.push({type:'text',text:setupHint})
  }else if(!m.content.includes(setupHint))m.content+='\n'+setupHint
 }
 const disabled=new Set(['web_search','web_fetch',...stalled])
 if(paused)disabled.add(paused)
 data.tools=data.tools.filter(t=>!disabled.has(t.function?.name))
 return paused||stalled.join('、')
}
