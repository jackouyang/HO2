// Drive the local agent registry directly. No HTTP listener, browser or second chat.
import {createRequire} from 'node:module'
import {randomUUID} from 'node:crypto'
import {pathToFileURL} from 'node:url'
const resolve=createRequire(process.argv[1]).resolve
const {installModelSelection}=await import(pathToFileURL(resolve('@deepseek-ai/dsh-agent')))
const {createUserMessage}=await import(pathToFileURL(resolve('@deepseek-ai/dsh-llm')))

export function runtime(ctx){
 const {agents,agentDefaultModel,sessions,sessionQuery}=ctx
 const cwd=process.cwd()
 const check=header=>{
  if(!header||header.cwd!==cwd||header.parentSession||header.origin==='subagent'||header.agentPreset)
   throw Error('不能续接其他目录、子代理或其他引擎的会话')
 }
 async function open(id){
  const current=agentDefaultModel.currentSelection()
  const opts={agentOptions:{provider:current.provider,model:current.model},
   setup:scope=>{installModelSelection(scope,{current,assembled:undefined})}}
  if(!id){
   const sessionId='session-'+randomUUID()
   const {agent}=await agents.create({...opts,sessionId,meta:{cwd}})
   await agent.whenIdle()
   return {sessionId}
  }
  let agent=agents.get(id)
  if(!agent){
   const view=await sessionQuery.observeSession(id)
   try{check(view.header)}finally{view[Symbol.dispose]()}
   agent=(await agents.resume({...opts,resumeSessionId:id})).agent
  }
  check(agent.session.header)
  await agent.whenIdle()
  return {sessionId:id}
 }
 return {open,async cancel({sessionId}){agents.get(sessionId)?.cancel({kind:'user'})},
  async prompt({sessionId,content}){
   const agent=agents.get(sessionId)
   check(agent?.session.header)
   if(agent.status!=='idle')throw Error('当前会话仍在执行')
   agent.followup(createUserMessage({content,source:{kind:'user'}}))
   return {sessionId}
  },
  async flush(sessionId){const a=agents.get(sessionId);if(a)await sessions.flush(a.session)}
 }
}
