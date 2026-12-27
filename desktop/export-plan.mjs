import {existsSync,statSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {textFile,safe,hash,ensure} from './workspace.mjs'
import {auditCsv} from './csv-audit.mjs'
import {capability,checkRecipe} from './evolution.mjs'

export function exportIntent(q){
 return /(?:导出|下载|生成.{0,8}报表|\bexport\b|\bdownload\b)/i.test(q)&&
 !/文案|按钮颜色|只改样式|不要导出|无需导出|(?:xlsx|pdf|excel|markdown|latex)\b/i.test(q)
}
// Read only a user-visible static source. Never infer expected values from the candidate download.
export function inferExport(path,q,data){
 if(!exportIntent(q)||!existsSync(join(path,'index.html')))return null
 const recipe=capability(data)
 if(!/csv/i.test(q)&&!recipe)return null
 const html=textFile(safe(path,'index.html'))
 // A vague report request may inherit CSV only where there is already a CSV download.
 if(!/csv/i.test(q)&&!(/\.csv\b/i.test(html)||[...html.matchAll(/<script\b[^>]*\bsrc=["'](?:\.\/)?([\w-]+\.js)["']/gi)].slice(0,8).some(m=>/\.csv\b/i.test(textFile(safe(path,m[1]))))))return null
 const sources=[...new Set([...html.matchAll(/fetch\(\s*['"](?:\.\/)?([a-zA-Z0-9_-]+\.json)['"]/g)].map(m=>m[1]))]
 const buttons=[...html.matchAll(/<button\b([^>]*)>([^<]*)<\/button>/gi)].filter(x=>/导出|下载|export|download/i.test(x[2]))
 if(sources.length!==1||buttons.length!==1)return null
 const id=buttons[0][1].match(/(?:^|\s)id=["']([A-Za-z][\w-]{0,63})["']/)?.[1]
 if(!id)return null
 const file=sources[0],raw=textFile(safe(path,file)),items=JSON.parse(raw)
 if(!Array.isArray(items)||!items.length||items.length>2000||!items[0]||typeof items[0]!=='object')return null
 const cols=Object.keys(items[0])
 if(!cols.length||cols.length>32||!items.every(v=>v&&Object.keys(v).length===cols.length&&cols.every(k=>Object.hasOwn(v,k)&&['string','number','boolean'].includes(typeof v[k]))))return null
 const filters=[...q.matchAll(/([\w\u4e00-\u9fa5]+)\s*[=＝]\s*([\w\u4e00-\u9fa5-]+)/g)]
 if(filters.length>1)return null
 const match=filters[0],key=match&&cols.find(c=>match[1].endsWith(c)),value=match?.[2]
 if(match?!key:(!/全部|所有|\ball\b/i.test(q)||/筛选|过滤|filter/i.test(q)))return null
 const rows=items.filter(r=>!key||String(r[key])===value)
 if(!rows.length)return null
 const expected=[cols,...rows.map(r=>cols.map(c=>String(r[c])))]
 const csv={file,source:hash(raw),origin:hash(path.toLowerCase()),filter:key?key+'='+value:'全部',expected,implicit:!/csv/i.test(q),
  recipe:recipe?{digest:recipe.digest,program:recipe.program}:null}
 const plan={entry:'index.html',required:['#'+id],limits:{},steps:[{action:'download',target:'#'+id}],maxLoadMs:3500,maxActionMs:3500,csv}
 return {...plan,id:hash(JSON.stringify(plan))}
}
export function assertSource(path,plan){
 const {id,...body}=plan
 ensure(hash(JSON.stringify(body))===id&&hash(textFile(safe(path,plan.csv.file)))===plan.csv.source,'验收数据或规则已变化，请重新确认')
}
const decode=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes)
export async function captureCsv(page,loc,dir,plan,item){
 const [download]=await Promise.all([page.waitForEvent('download',{timeout:3000}),loc.click()])
 try{
  ensure(/\.csv$/i.test(download.suggestedFilename()),'需要下载 .csv 文件')
  const path=await download.path()
  ensure(path&&statSync(path).size<=1048576,'文件缺失或超过 1 MiB')
  const bytes=readFileSync(path)
  ensure(bytes.length<=1048576,'文件过大')
  const text=decode(bytes)
  mkdirSync(join(dir,'artifacts'),{recursive:true})
  item.digest=hash(bytes)
  writeFileSync(join(dir,'artifacts',item.digest+'.bin'),bytes)
  const r=plan.csv.recipe
  if(r)item.reuse={digest:r.digest,pass:checkRecipe(r.program,text,plan.csv.expected)}
  item.audit=auditCsv(text,plan.csv.expected)
  if(r)ensure(item.reuse.pass===item.audit.ok,'复用规则和独立对账不一致')
  ensure(item.audit.ok,(r?'迁移检查未通过 · ':'')+item.audit.message)
 }finally{await download.delete().catch(()=>{})}
}
export function verifyCsv(dir,plan,item){
 ensure(/^[0-9a-f]{64}$/.test(item.digest),'缺少下载证据')
 const bytes=readFileSync(join(dir,'artifacts',item.digest+'.bin'))
 ensure(bytes.length<=1048576&&hash(bytes)===item.digest,'下载证据已变化')
 const text=decode(bytes),audit=auditCsv(text,plan.csv.expected)
 ensure(audit.ok&&item.audit?.ok&&audit.rows===item.audit.rows,'下载复核失败')
 if(plan.csv.recipe)ensure(item.reuse?.pass===true&&item.reuse.digest===plan.csv.recipe.digest&&checkRecipe(plan.csv.recipe.program,text,plan.csv.expected),'能力复核失败')
 return text
}
