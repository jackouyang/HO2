import {join,dirname} from 'node:path'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {mkdtempSync,renameSync,writeFileSync,existsSync,lstatSync,realpathSync} from 'node:fs'
import {ensure,textFile,directory} from './workspace.mjs'
import {parseCsv} from './csv-audit.mjs'

const clean=(v,n)=>typeof v==='string'&&v.length<=n&&!/[\x00-\x09\x0b-\x1f\u202a-\u202e\u2066-\u2069]/.test(v)
const numeric=v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<1e14
const cell=v=>typeof v==='string'&&/^-?(?:0|[1-9]\d{0,12})(?:\.\d{1,8})?$/.test(v)?Number(v):v

// No model-supplied path. A CSV must be named explicitly in the request.
export function csvInput(question,project){
 const names=[...question.matchAll(/@([\p{L}\p{N}_-][\p{L}\p{N}_.-]{0,100}\.csv)(?![\w.])/giu)]
 if(!names.length)return null
 ensure(names.length===1,'请一次指定一个 @文件名.csv')
 const name=names[0][1],root=directory(project),p=join(root,name)
 ensure(!/secret|password|token|credential|private/i.test(name)&&existsSync(p),'请检查项目根目录中的 CSV 文件名')
 const st=lstatSync(p)
 ensure(!st.isSymbolicLink()&&st.isFile()&&st.nlink===1&&st.size<=256*1024&&dirname(realpathSync(p))===root,'无法安全读取 CSV')
 const [columns,...rows]=parseCsv(textFile(p))
 ensure(columns?.length&&rows.length&&rows.length<=250,'CSV 应有表头及 1 至 250 条数据')
 return {name,columns,rows:rows.map(r=>r.map(cell))}
}
export function orderOf(raw,goal,csv){
 ensure(typeof raw.word==='boolean'&&(raw.word||raw.sheet),'没有可创建的文档')
 ensure(!csv||raw.sheet,'本次需生成 CSV 对应的表格')
 ensure(!/excel|电子表格|工作簿|\.xlsx/i.test(goal)||raw.sheet,'需要 Excel 表格')
 ensure(!/\bword\b|word文档|\.docx/i.test(goal)||raw.word,'需要 Word 文档')
 let title=raw.title??'工作简报',body=raw.body??''
 ensure(clean(title,100)&&title.trim()&&!title.includes('\n')&&clean(body,6000)&&(!raw.word||raw.sheet||body.trim()),'请提供完整的标题和正文')
 let sheet=null
 if(raw.sheet){
  const {op='none',column=0}=raw.sheet
  const {columns,rows}=csv||raw.sheet
  ensure(Array.isArray(columns)&&columns.length>=1&&columns.length<=12&&columns.every(x=>clean(x,64)&&x.trim())&&new Set(columns.map(x=>x.toLowerCase())).size===columns.length,'需要 1 至 12 个不同列名')
  ensure(Array.isArray(rows)&&rows.length>0&&rows.length<=250&&rows.every(r=>Array.isArray(r)&&r.length===columns.length&&r.every(v=>numeric(v)||clean(v,500))),'表格应有 1 至 250 行，每行与列名对应')
  ensure(['sum','average','min','max','none'].includes(op)&&Number.isInteger(column)&&column>=0&&column<columns.length,'不支持的运算或列')
  const table=rows.map(r=>r.map(cell))
  if(op!=='none')ensure(table.every(r=>numeric(r[column])),'汇总列必须全部是数值')
  if(!csv&&op!=='none'&&!/示例|模拟|样例|sample|mock/i.test(goal)){
   const numbers=(goal.normalize('NFKC').replace(/(?<=\d),(?=\d{3}\b)/g,'').match(/-?\d+(?:\.\d+)?/g)||[]).map(Number)
   for(const row of table){
    const i=numbers.indexOf(row[column])
    ensure(i>=0,'汇总列含有无法从原文核对的数字，请提供明确数值或 @文件名.csv')
    numbers.splice(i,1)
   }
  }
  sheet={op,column,columns,rows:table}
  if(raw.word&&op!=='none'){
   // Text generated before the spreadsheet is calculated must never supply totals.
   const field=columns[column],values=table.map(r=>r[column])
   const hi=Math.max(...values),lo=Math.min(...values)
   const label=columns.findIndex((_,i)=>i!==column&&table.every(r=>typeof r[i]==='string'&&r[i].length>0&&r[i].length<=45))
   const group=v=>label<0?'':table.filter(r=>r[column]===v).map(r=>r[label]).slice(0,5).join('、')
   title=field+'简报'
   body='共核对 '+values.length+' 条记录。'
   if(hi===lo)body+='各项'+field+'均为 '+hi+'。'
   else if(label>=0)body+=group(hi)+'的'+field+'最高，为 '+hi+'。'+group(lo)+'最低，为 '+lo+'。'
   else body+=field+'最高为 '+hi+'，最低为 '+lo+'。'
  }
 }
 return {word:raw.word,title,body,sheet}
}
export function verifyTotal(order,result){
 const s=order.sheet
 if(!s||s.op==='none')return
 const nums=s.rows.map(row=>row[s.column]),sum=nums.reduce((a,b)=>a+b,0)
 const v={sum,average:sum/nums.length,min:Math.min(...nums),max:Math.max(...nums)}[s.op]
 const actual=Number(result.split(' ').pop())
 ensure(Number.isFinite(actual)&&Math.abs(v-actual)<=1e-10*Math.max(1,Math.abs(v)),'Excel 与独立复算不一致')
}
export async function createOffice(order,dir,signal,progress){
 signal.throwIfAborted()
 const base=directory(dir),out=join(base,'delivery')
 ensure(!existsSync(out),'交付目录已存在，停止以避免覆盖')
 const work=mkdtempSync(join(base,'office-'))
 const child=spawn(join(import.meta.dirname,'bin','OfficeDriver.exe'),[],{cwd:work,windowsHide:true,stdio:['pipe','pipe','ignore'],env:{...process.env,TEMP:work,TMP:work}})
 const stop=()=>{try{writeFileSync(join(work,'cancel'),'1')}catch{}}
 signal.addEventListener('abort',stop,{once:true})
 let complete,timedOut=false
 const timer=setTimeout(()=>{timedOut=true;stop()},80000)
 const hard=setTimeout(()=>child.kill(),105000)
 try{
  await new Promise((ok,no)=>{
   child.once('error',no)
   child.once('close',ok)
   const stream=createInterface({input:child.stdout})
   stream.on('line',line=>{
    try{
     const m=JSON.parse(line)
     if(m.progress){if(!signal.aborted)progress(m.progress)}
     else complete=m
    }catch{stop()}
   })
   child.stdin.on('error',()=>{})
   child.stdin.end(JSON.stringify(order))
  })
 }finally{clearTimeout(timer);clearTimeout(hard);signal.removeEventListener('abort',stop)}
 signal.throwIfAborted()
 ensure(!timedOut&&complete?.ok,complete?.error||'Office 没有完成，请检查是否已安装并激活桌面版 Office')
 verifyTotal(order,complete.result)
 const files=[...(order.sheet?['Table.xlsx']:[]),...(order.word?['Brief.docx']:[])]
 for(const name of files)ensure(lstatSync(join(work,name)).size>900,'输出文件不完整')
 // Publish only the validated output files, never Office temporary files.
 const ready=mkdtempSync(join(base,'verified-'))
 for(const name of files)renameSync(join(work,name),join(ready,name))
 renameSync(ready,out)
 return {files,out,summary:complete.result||order.title}
}
