import {spawnSync} from 'node:child_process'
import {join} from 'node:path'
import {limit,permit} from './budget.mjs'
export function allocate(used,want,{progress=false,essential=true,continuation=false}={}){
 // Reserve for verification and at least one product repair. Borrow only after real progress.
 const grant=permit('build',{calls:0,tokens:0,ms:0},want)
 const borrow=progress&&(essential||continuation)
 const reserved=borrow?{tokens:4250,calls:7,ms:102000}:grant.reserved
 const free=Object.fromEntries(Object.keys(limit).map(k=>[k,limit[k]-used[k]-reserved[k]]))
 const cap=Math.max(0,Math.min(want,3200,free.tokens))
 if(free.calls<1||free.ms<3000||cap<180)throw Error('construction reserve')
 return {used,stage:continuation?'resume':'module',reserved,free,cap,timeout:Math.min(free.ms,100000),loan:Math.max(0,used.tokens+cap-(limit.tokens-grant.reserved.tokens))}
}
export function link(files,library){
 const sources=Object.fromEntries(Object.entries(files).filter(([f])=>f.endsWith('.js')))
 const html=files['index.html']
 if(html){
  if(!/<body\b/i.test(html)||!/<\/html>/i.test(html))return {ok:false,error:'incomplete HTML'}
  for(const m of html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)=["']([^"']+)["']/gi)){
   const asset=m[1].replace(/^\.\//,'')
   if(!Object.hasOwn(files,asset))return {ok:false,error:'missing HTML dependency '+asset}
  }
 }
 if(library)sources['lib/three.module.js']=library
 const r=spawnSync(process.execPath,['--experimental-vm-modules','--no-warnings',join(import.meta.dirname,'link-check.mjs')],{input:JSON.stringify(sources),windowsHide:true,timeout:5000,encoding:'utf8'})
 if(r.status!==0)throw Error(r.stderr||'module check failed')
 const out=JSON.parse(r.stdout)
 if(!out.ok)for(const [name,src] of Object.entries(sources)){
  if(!out.error.startsWith(name+' '))continue
  const t=spawnSync(process.execPath,['--input-type=module','--check'],{input:src,encoding:'utf8',windowsHide:true,timeout:5000})
  if(t.status!==0)out.error+=' '+t.stderr.slice(0,420)
 }
 return out
}
export function clean(raw){
 const s=raw.trim().replace(/^```(?:js|html|javascript|json|css)?[ \t]*\r?\n/i,'')
 return s.replace(/\r?\n```\s*$/,'').trimEnd()
}
export function checkpoint(src){
 const lines=src.trimEnd().split('\n')
 if(lines.length<3)throw Error('no safe line break')
 lines.pop()
 return lines.join('\n')
}
export function append(base,more){
 const a=base.split('\n'),b=clean(more).split('\n')
 for(let length=Math.min(a.length,b.length,80);length>=1;length--){
  if(a.slice(-length).join('\n').trim()===b.slice(0,length).join('\n').trim()&&b.slice(0,length).join('').trim().length>=8){b.splice(0,length);break}
 }
 const next=b.join('\n')
 if(next.slice(0,125).length>=100&&base.includes(next.slice(0,125)))throw Error('repeated prefix')
 return base+'\n'+next
}
export function bootstrap(names){
 if(names.some(n=>!/^\w+\.js$/.test(n)))throw Error('invalid module name')
 return ["import * as THREE from './lib/three.module.js'",...names.map((n,i)=>"import part"+i+" from './"+n+"'"),'export const G = {}',...names.map((n,i)=>'part'+i+'(G, THREE)')].join('\n')+'\n'
}
export function wrap(src){
 const s=clean(src)
 if(/^export\s+default\s+function/.test(s))return s
 return 'export default function install(G, THREE){\n'+s+'\n}\n'
}
