import {createServer} from 'node:http'
export async function local(t,callback,capacity){
 const server=createServer(async(req,res)=>{
  if(req.url==='/health'){res.end(JSON.stringify({model:'stub-a',max_context:capacity}));return}
  if(req.url==='/v1/models'){res.end(JSON.stringify({data:[{id:'stub-a'},{id:'stub-b'}]}));return}
  let body=''
  for await(const part of req)body+=part
  const reply=callback(JSON.parse(body))
  if(!reply)return
  if(typeof reply==='string'&&!JSON.parse(body).stream){
   res.end(JSON.stringify({choices:[{message:{role:'assistant',content:reply}}],timings:{predicted_per_second:112.56}}))
   return
  }
  const tool=typeof reply!=='string'
  const delta=tool?{role:'assistant',tool_calls:[{type:'function',index:0,id:'tool'+JSON.parse(body).messages.length,function:{name:reply.name,arguments:JSON.stringify(reply.args)}}]}:{role:'assistant',content:reply}
  res.writeHead(200,{'Content-Type':'text/event-stream'})
  const send=(delta,reason)=>res.write('data: '+JSON.stringify({id:'stub',object:'chat.completion.chunk',model:'stub-a',created:3,choices:[{index:0,delta,finish_reason:reason}]})+'\n\n')
  send(delta,null);send({},tool?'tool_calls':'stop')
  res.write('data: '+JSON.stringify({choices:[],usage:{completion_tokens:18},timings:{predicted_per_second:tool?87.4:120.75}})+'\n\n')
  res.end('data: [DONE]\n\n')
 })
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
 t.after(()=>{server.closeAllConnections();server.close()})
 return server.address().port
}
