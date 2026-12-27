import {spawn} from 'node:child_process'
import {existsSync,statSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {save,hash,json,ensure} from './workspace.mjs'
import {retrieve,splitPaper} from './scholar.mjs'
import {consumer} from './consumer.mjs'
const home=resolve(import.meta.dirname,'../.qset-local/v14')
const version='minilm-multi-2c4055b-v1'
export function encoderReady(){
 try{return statSync(join(home,'model_quantized.onnx')).size===118308126&&statSync(join(home,'tokenizer.json')).size===17082913}
 catch{return false}
}
export function encode(texts,policy,signal){
 return new Promise((ok,no)=>{
  const child=spawn(process.platform==='win32'?'python':'python3',['-I','-B',join(import.meta.dirname,'embed_cpu.py')],{cwd:home,windowsHide:true,timeout:90000,signal,env:{...process.env,TEMP:home,TMP:home,TMPDIR:home},stdio:['pipe','pipe','pipe']})
  let out='',err=''
  child.on('error',no);child.stdin.on('error',()=>{})
  child.stdout.on('data',buf=>out+=buf)
  child.stderr.on('data',buf=>err=(err+buf).slice(-220))
  child.on('close',code=>{
   try{
    ensure(code===0,'本地编码器不可用 '+err)
    const list=JSON.parse(out)
    ensure(list.length===texts.length&&list.every(valid),'无效向量')
    ok(list)
   }catch(e){no(e)}
  })
  child.stdin.end(JSON.stringify({texts,batch:policy.batch,threads:policy.threads}))
 })
}
function valid(s){return typeof s==='string'&&s.length===2048&&/^[a-z0-9+/]+$/i.test(s)}
function unpack(s){const b=Buffer.from(s,'base64');return new Float32Array(b.buffer,b.byteOffset,384)}
function dot(a,b){let n=0;for(let i=0;i<384;i++)n+=a[i]*b[i];return n}
const sentence=(p,b)=>p.title.slice(0,180)+'\n'+b.text
function key(p,b){return hash(sentence(p,b))}
export function fuse(chunks,scores){
 const lexical=chunks.filter(c=>c.score>0).sort((a,b)=>b.score-a.score)
 for(const c of chunks)c.sim=scores.get(key(c.paper,c.block))
 const semantic=chunks.filter(c=>c.sim>=.36).sort((a,b)=>b.sim-a.sim)
 const ranks=new Map(lexical.map((c,i)=>[c,i+1])),dense=new Map(semantic.map((c,i)=>[c,i+1]))
 for(const c of chunks){
  const lex=ranks.get(c),vec=dense.get(c)
  c.rank={lex,vec,cosine:c.sim==null?null:+c.sim.toFixed(3)}
  c.score=(lex?1/(30+lex):0)+(vec?1/(30+vec):0)
 }
}
export async function hybrid(library,task,budget,{folder,signal,policy=consumer(),encoder=encode,enabled=true}={}){
 const fallback=reason=>({...retrieve(library,task,budget),retrieval:{method:'BM25',reason}})
 const ids=task.paperIds||[]
 if(!enabled||!task.question?.trim()||!library.length)return fallback('')
 if(encoder===encode&&!encoderReady())return fallback('未安装本地语义编码器')
 signal?.throwIfAborted()
 try{
  const file=join(folder,'vectors-v1.json')
  let cache={}
  try{if(existsSync(file)&&statSync(file).size<96*1024*1024){const d=json(file);if(d.version===version)cache=d.entries||{}}}catch{}
  const live={},selected=new Map(),missing=[]
  for(const p of library){
   if(!p.pages?.length||p.retracted)continue
   for(const b of splitPaper(p)){
    const id=key(p,b)
    if(valid(cache[id]))live[id]=cache[id]
    if(!ids.length||ids.includes(p.id))selected.set(id,{p,b})
   }
  }
  for(const [id,{p,b}] of selected)if(!live[id])missing.push({id,text:sentence(p,b),part:b.part})
  if(!selected.size)return fallback('')
  missing.sort((a,b)=>a.part-b.part)
  const indexing=typeof task.indexProgress==='function'
  const length=indexing?missing.length:Math.min(missing.length,policy.indexBatch)
  let query
  for(let offset=0;offset<length||offset===0&&!indexing;offset+=policy.indexBatch){
   const batch=missing.slice(offset,offset+policy.indexBatch)
   const texts=batch.map(t=>t.text)
   if(!indexing)texts.unshift(task.question.slice(0,1200))
   const vs=await encoder(texts,policy,signal)
   signal?.throwIfAborted()
   if(!indexing)query=unpack(vs.shift())
   batch.forEach((entry,i)=>live[entry.id]=vs[i])
   if(batch.length||Object.keys(cache).length!==Object.keys(live).length)save(file,{version,entries:live})
   if(indexing)task.indexProgress(selected.size-missing.length+offset+batch.length,selected.size)
  }
  if(indexing)return {retrieval:{method:'MiniLM',indexed:selected.size,total:selected.size,computed:length,cacheHits:selected.size-length}}
  const scores=new Map()
  for(const id of selected.keys())if(live[id])scores.set(id,dot(query,unpack(live[id])))
  return {...retrieve(library,task,budget,chunks=>fuse(chunks,scores)),retrieval:{method:'BM25 + MiniLM · RRF',indexed:scores.size,total:selected.size,computed:length,cacheHits:scores.size-length}}
 }catch(e){signal?.throwIfAborted();return fallback(e.message.slice(0,260))}
}
