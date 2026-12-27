// Keep the server's decoding rate. Wall time includes prompt processing and tools.
export function decodeRate(timings){
 const rate=timings?.predicted_per_second
 if(Number.isFinite(rate)&&rate>0)return rate
}

// Observe the final timing event without buffering or changing DSH's response.
export function observeRate(response,record){
 if(!response.ok||!response.body||!response.headers.get('content-type')?.includes('text/event-stream'))return response
 const decoder=new TextDecoder()
 let pending='',skip=false,done=false,first,last
 function line(s){
  if(!skip&&s.startsWith('data:')&&(s.includes('"timings"')||s.includes('"x_completion_tokens"')||s.includes('[DONE]'))){
   try{
    const raw=s.slice(5).trim()
    if(raw==='[DONE]'){
     done=true
     if(first&&last.tokens>first.tokens&&last.at-first.at>=30)record(1000*(last.tokens-first.tokens)/(last.at-first.at),true)
     return
    }
    const value=JSON.parse(raw),tokens=value.x_completion_tokens
    if(Number.isSafeInteger(tokens)&&tokens>0&&(!last||tokens>last.tokens)){
     last={tokens,at:performance.now()};first??=last
    }
    const rate=decodeRate(value.timings)
    if(rate){done=true;record(rate)}
   }catch{} // Optional telemetry must never interrupt the reply.
  }
  skip=false
 }
 const stream=response.body.pipeThrough(new TransformStream({
  transform(bytes,controller){
   controller.enqueue(bytes)
   if(done)return
   const parts=(pending+decoder.decode(bytes,{stream:true})).split('\n')
   pending=parts.pop()
   for(const part of parts)line(part)
   if(pending.length>65536){pending='';skip=true}
  },
  flush(){if(!done)line(pending+decoder.decode())}
 }))
 return new Response(stream,{status:response.status,statusText:response.statusText,headers:response.headers})
}
