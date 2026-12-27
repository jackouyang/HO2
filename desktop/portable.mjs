// Standalone research workspace for macOS and Windows. Bind only to loopback.
import {createServer} from 'node:http'
import {randomUUID} from 'node:crypto'
import {mkdirSync,readFileSync,existsSync,unlinkSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {once} from 'node:events'
import os from 'node:os'
import {ResearchDesk} from './research-desk.mjs'
import {collection,importPaper} from './scholar.mjs'
import {recommend} from './recommend.mjs'
import {ensure} from './workspace.mjs'
export async function portable({port=1234,model='',data=resolve(import.meta.dirname,'../.qset-local/portable'),hw}={}){
 ensure(Number.isInteger(port)&&port>0&&port<=65535,'Invalid model port')
 mkdirSync(data,{recursive:true})
 const lock=join(data,'portable.lock')
 if(existsSync(lock)){
  const pid=Number(readFileSync(lock))
  try{process.kill(pid,0)}catch(e){if(e.code==='ESRCH')unlinkSync(lock)}
 }
 writeFileSync(lock,String(process.pid),{flag:'wx'})
 const token=randomUUID(),project='portable',library=collection(data,project)
 let selected='',url=''
 const machine=hw||{platform:process.platform,arch:process.arch,ramTotal:os.totalmem(),ramFree:os.freemem(),threads:os.availableParallelism(),gpuFree:0,gpuTotal:0}
 const desk=new ResearchDesk({data,connection:()=>({selection:selected,port}),hw:machine})
 const check=async()=>{
  if(desk.busy)return
  try{
   const r=await fetch('http://127.0.0.1:'+port+'/v1/models',{signal:AbortSignal.timeout(2500),redirect:'error'})
   const ids=(await r.json()).data.map(e=>e.id).filter(id=>typeof id==='string'&&!/embed|rerank/i.test(id))
   selected=(model?ids.find(x=>x===model):ids[0])||''
  }catch{selected=''}
 }
 const assets={'/':'portable.html','/research.js':'research.js','/app.css':'app.css','/research.css':'research.css'}
 const host=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'")
  res.setHeader('Referrer-Policy','no-referrer')
  try{
   if('http://'+req.headers.host!==url){res.writeHead(403).end();return}
   if(req.method==='GET'&&Object.hasOwn(assets,req.url)){
    const file=assets[req.url]
    res.setHeader('Content-Type',(file.endsWith('css')?'text/css':file.endsWith('js')?'text/javascript':'text/html')+'; charset=utf-8')
    res.end(readFileSync(join(import.meta.dirname,'ui',file)));return
   }
   if(req.method!=='POST'||req.url!=='/action'||req.headers.origin!==url||req.headers['x-ho2']!==token){res.writeHead(403).end();return}
   const b=[];let n=0
   for await(const part of req){n+=part.length;ensure(n<=11300000,'文件过大');b.push(part)}
   const a=JSON.parse(Buffer.concat(b))
   ensure(!a.advisor,'便携版只使用本地推理')
   let result
   if(a.action==='import'){
    const doc=await importPaper(a);library.add([doc]);result=doc.title
   }else{
    result=desk.act(project,a)
    if(a.action==='list'){
     result.service=selected||'未连接 · 端口 '+port
     result.recommendations=recommend(machine).filter(x=>!x.community&&x.idle.mode!=='hybrid').slice(0,4)
    }
    if(['add','resume'].includes(a.action))void desk.tick().catch(console.error)
   }
   res.setHeader('Content-Type','application/json');res.end(JSON.stringify({result}))
  }catch(e){res.writeHead(400,{'Content-Type':'application/json'}).end(JSON.stringify({error:e.message}))}
 })
 host.listen(0,'127.0.0.1')
 await once(host,'listening')
 url='http://127.0.0.1:'+host.address().port
 await check();desk.start()
 const timer=setInterval(check,15000);timer.unref()
 const stop=async()=>{
  clearInterval(timer);desk.stop();host.closeAllConnections();host.close()
  if(existsSync(lock)&&readFileSync(lock,'utf8')===String(process.pid))unlinkSync(lock)
 }
 return {link:url+'/#'+token,desk,stop}
}
if(pathToFileURL(process.argv[1]||'').href===import.meta.url){
 const server=await portable({port:Number(process.argv[2]||1234),model:process.argv[3]||''})
 console.log('HO2 1.4 · Open this private link on this device\n'+server.link)
 for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>void server.stop())
}
