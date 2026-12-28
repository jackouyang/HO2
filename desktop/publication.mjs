import {existsSync,mkdtempSync,readFileSync,writeFileSync,rmSync,renameSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {ensure} from './workspace.mjs'
// Surface a distinctive additional match without treating it as a verified claim.
export function supportingPage(item,pages){
 const words=t=>t.normalize('NFKC').toLowerCase().replace(/-\s+/g,'').match(/[\p{L}]+/gu)||[]
 const strings=pages.map(p=>' '+words(p).join(' ')+' ')
 const claim=words(item.claim)
 for(let size=8;size>=3;size--)for(let k=0;k+size<=claim.length;k++){
  const phrase=claim.slice(k,k+size).join(' ')
  if(phrase.length<25||!phrase.split(' ').some(t=>t.length>=12&&!strings[item.page-1].includes(' '+t+' ')&&!words(item.name||'').includes(t)))continue
  const at=strings.findIndex(t=>t.includes(' '+phrase+' '))
  if(at>=0&&at+1!==item.page&&!strings.some((t,i)=>i!==at&&t.includes(' '+phrase+' ')))return {page:at+1,phrase}
 }
}
const execute=promisify(execFile)
const esc=s=>String(s??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]))
const tex=v=>String(v||'').replace(/[{}\\\r\n]/g,' ').replace(/[%&#_$]/g,'\\$&').replace(/[~^]/g,' ').replace(/\s+/g,' ').trim()
export function bibliography(r){
 const ids=[...new Set([...r.answer.matchAll(/\[(\d+)\]/g)].map(m=>Number(m[1])))].sort((a,b)=>a-b)
 const rows=ids.map(id=>r.sources.items.find(i=>i.id===id))
 ensure(ids.length&&ids.length===r.audit.ids.length&&ids.every(i=>r.audit.ids.includes(i)),'Inconsistent citation ledger')
 for(const item of rows)ensure(item&&/^10\.\d{4,9}\/[-._;()/:a-z0-9]+$/i.test(item.doi)&&Number.isInteger(item.page)&&item.page>0&&/^[a-f0-9]{64}\.pdf$/.test(item.file),'Unverified reference')
 ensure(new Set(rows.map(i=>i.doi.toLowerCase())).size===rows.length,'Repeated DOI')
 return rows
}
export function bibtex(rows){
 return rows.map(i=>{
  const m=i.citation||{}
  const type=i.authors&&i.year&&i.venue?(m.type==='journal-article'?'article':m.type==='proceedings-article'?'inproceedings':'misc'):'misc'
  const venue=type==='article'?'journal':type==='inproceedings'?'booktitle':'howpublished'
  const values={author:(i.authors||'').split(/;\s*/).join(' and '),title:i.name,year:i.year,[venue]:i.venue,volume:m.volume,number:m.number,pages:m.pages?.replace(/(\d)[–-](\d)/g,'$1--$2'),publisher:m.publisher,doi:i.doi,url:'https://doi.org/'+i.doi,note:'Cited PDF page '+i.page}
  if(i.related)values.note+=', additional text match on PDF page '+i.related.page
  const fields=Object.entries(values).filter(([,v])=>v).map(([k,v])=>'  '+k+' = {'+(k==='title'?'{'+tex(v)+'}':tex(v))+'}')
  return '@'+type+'{ho2ref'+i.id+',\n'+fields.join(',\n')+'\n}'
 }).join('\n\n')+'\n'
}
export function publicationHTML(r,rows=bibliography(r)){
 const tr=(en,zh)=>r.zh?zh:en
 const para=t=>esc(t).split(/\n+/).filter(Boolean).map(x=>'<p>'+x.replace(/\[(\d+)\]/g,'<a class="ref" href="#ref$1">[$1]</a>')+'</p>').join('')
 const chapters=r.sections?.length?r.sections:[{name:tr('Review','综合分析'),text:r.answer}]
 const blocks=chapters.map((x,i)=>'<section id="section'+i+'"><h2><span>'+String(i+1).padStart(2,'0')+'</span>'+esc(x.name)+'</h2>'+para(x.text)+'</section>').join('')
 const related=i=>i.related&&Number.isInteger(i.related.page)?' · <a href="papers/'+i.file+'#page='+i.related.page+'">'+tr('Text match p. ','文字匹配页 ')+i.related.page+'</a>':''
 const refs=rows.map(i=>'<article id="ref'+i.id+'"><div class="num">['+i.id+']</div><div><strong>'+esc(i.name)+'</strong><p>'+esc([i.authors,i.year,i.venue].filter(Boolean).join(' · '))+'</p><a href="https://doi.org/'+esc(i.doi)+'">'+esc(i.doi)+'</a> · <a class="pdf" href="papers/'+i.file+'#page='+i.page+'">PDF p. '+i.page+'</a>'+related(i)+'<details><summary>'+tr('Check the original passage','核对原文')+'</summary>'+paraPlain(i.text)+(i.related?paraPlain(i.related.phrase):'')+'</details></div></article>').join('')
 const s=r.screening
 const stats=[[s.candidates,tr('candidates','候选文献')],[s.papers,tr('open PDFs','开放全文')],[s.pages,tr('pages indexed','索引页数')],[rows.length,tr('papers cited','引文来源')]]
 const links=chapters.map((x,i)=>'<a href="#section'+i+'">'+esc(x.name)+'</a>').join('')
 const method=tr('Search and limitations','检索方法与局限')
 return '<!doctype html><html lang="'+(r.zh?'zh-CN':'en')+'"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'"><title>'+esc(r.title)+'</title><style>'+css+'</style><body><main id="top">'+
 '<header><b>HO2</b> / '+tr('RESEARCH','自主研究')+'<span>'+tr('LITERATURE REVIEW','文献综述')+' &nbsp; 1.6</span></header>'+
 '<h1>'+esc(r.title)+'</h1><div class="topic">'+esc(r.topic)+'</div>'+
 '<div class="stats">'+stats.map(([n,t])=>'<div><b>'+esc(n)+'</b>'+t+'</div>').join('')+'</div>'+
 (r.lead?'<aside><h3>'+tr('Abstract','摘要')+'</h3>'+para(r.lead)+'</aside>':'')+
 '<nav>'+links+'<a href="#sources">'+tr('References','参考文献')+'</a></nav>'+blocks+
 '<section class="methods"><h2>'+method+'</h2>'+esc((r.providers||[]).join(' · '))+' · '+esc(r.sources.retrieval.method)+'<p>'+
 tr('The local model read selected passages from accessible PDFs. It checked drafts against excerpts. These checks can miss errors. Page numbers refer to PDF pages, including cover sheets. Check the bylines before formal use.','本机模型阅读开放全文中的检索片段，并回查原文。自动复核可能遗漏错误。页码包含 PDF 封面页，正式引用请核对作者。')+
 '</p>'+r.audit.notes.slice(1).map(paraPlain).join('')+
 '<p>'+esc([r.model,r.meter.calls+tr(' local calls',' 次本地请求'),r.meter.tokens+' tokens'].join(' · '))+'</p><details><summary>'+tr('Search history','检索记录')+'</summary>'+r.queries.map(paraPlain).join('')+'</details></section>'+
 '<div id="sources"><h2>'+tr('References','参考文献')+'</h2>'+refs+'</div><footer>HO2 / '+tr('Local model draft','本地模型初稿')+'<a href="#top">'+tr('Back to top','返回顶部')+' ↑</a></footer></main></body></html>'
}
function paraPlain(x){return '<p>'+esc(x)+'</p>'}
const css='*{box-sizing:border-box}body{background:#f0f3f2;color:#162f3d;margin:0;font:18px/1.64 Georgia,"Songti SC",serif;overflow-wrap:anywhere}main{max-width:900px;margin:28px auto;background:#fffefa;padding:clamp(19px,6vw,76px)}header,footer,nav,.topic,h3,.stats,.methods,article{font:15px/1.5 system-ui,sans-serif}header,footer{display:flex;align-items:center;gap:8px;border-top:3px solid #165d60;padding-top:12px;color:#145558;font-size:12px;letter-spacing:.1em}header b{font-size:20px}header span,footer a{margin-left:auto}h1,h2{line-height:1.12;letter-spacing:-.025em;text-wrap:balance;font-weight:normal}h1{font-size:clamp(35px,5vw,54px);margin:35px 0 14px}h2{font-size:30px;margin:1.35em 0 .5em}h2 span,.num,h3{font:600 14px system-ui;color:#a2451f;margin-right:14px}p{margin:.7em 0}.topic{color:#506577;font-size:17px}.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:2px;margin:24px 0}.stats div{background:#153f48;color:white;padding:13px;font-size:13px}.stats b{display:block;color:#f8d5a1;font:29px Georgia}aside{padding:4px 20px;border-left:3px solid #ac5528;background:#f9f2e6}nav{display:flex;gap:8px 18px;flex-wrap:wrap;margin:21px 0}a,summary{color:#006263;text-underline-offset:3px;cursor:pointer}.ref{font:600 .78em system-ui;text-decoration:none}.methods{margin-top:30px;padding:17px;background:#eef3f1}.methods h2{font:24px Georgia;margin-top:0}article{display:grid;grid-template-columns:42px 1fr;padding:17px 0;border-top:1px solid #c6d4d1}article p{margin:4px 0}article:target{background:#ffefd3}details{margin-top:7px}details p{white-space:pre-wrap;color:#334650}footer{margin-top:32px}@media screen and (max-width:600px){main{margin:0}.stats{grid-template-columns:1fr 1fr}article{grid-template-columns:32px minmax(0,1fr)}}@page{size:A4;margin:18mm 19mm}@media print{*{print-color-adjust:exact;-webkit-print-color-adjust:exact}body{font-size:11.5pt;line-height:1.47;background:white}main{margin:0;padding:0;background:white}h1{font-size:30pt;margin-top:22px}h2{font-size:19pt;break-after:avoid;margin-top:25px}p{orphans:3;widows:3}nav,details,footer a{display:none}article,aside,.stats,.methods{break-inside:avoid}.methods,article,.topic{font-size:10pt}article{font-size:9.5pt;line-height:1.34;padding:8px 0}article p{margin:2px 0}#sources h2{margin-bottom:10px}.pdf{color:inherit;text-decoration:none}#sources{break-before:auto}#sources h2{break-after:avoid;padding-top:20px}footer{break-before:avoid;margin-top:12px}#sources h2{margin-top:0}}'
function browser(){
 const paths=process.platform==='win32'?[process.env['ProgramFiles(x86)'],process.env.ProgramFiles,process.env.LOCALAPPDATA].filter(Boolean).flatMap(root=>['Microsoft/Edge/Application/msedge.exe','Google/Chrome/Application/chrome.exe'].map(p=>join(root,p))):
 process.platform==='darwin'?['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge','/Applications/Chromium.app/Contents/MacOS/Chromium']:['/usr/bin/chromium','/usr/bin/google-chrome']
 return paths.find(p=>existsSync(p))
}
export async function publish(r,folder,signal){
 const rows=bibliography(r)
 writeFileSync(join(folder,'report.bib'),bibtex(rows))
 writeFileSync(join(folder,'report.html'),publicationHTML(r,rows))
 const files=['report.html','report.bib','report.md']
 const exe=browser()
 const work=mkdtempSync(join(resolve(folder),'print-'))
 try{
  ensure(exe,'Chrome / Edge / Chromium')
  const out=join(work,'report.pdf')
  await execute(exe,['--headless','--disable-gpu','--disable-extensions','--no-first-run','--disable-background-networking','--no-default-browser-check','--user-data-dir='+join(work,'session'),'--no-pdf-header-footer','--print-to-pdf='+out,pathToFileURL(resolve(folder,'report.html')).href],{timeout:40000,windowsHide:true,signal,env:{...process.env,TEMP:work,TMP:work,TMPDIR:work}})
  const pdf=readFileSync(out)
  ensure(pdf.length>2000&&pdf.subarray(0,5).toString()==='%PDF-'&&pdf.subarray(-80).includes('%%EOF'),'PDF')
  renameSync(out,join(folder,'report.pdf'))
  files.unshift('report.pdf')
 }catch(e){
  signal.throwIfAborted()
  r.audit.notes.push(r.zh?'未能自动打印 PDF，请用 Chrome 或 Edge 打开 HTML 打印。':'Automatic PDF export unavailable. Open the HTML in Chrome or Edge and print to PDF.')
 }finally{try{rmSync(work,{recursive:true,force:true,maxRetries:3})}catch{}}
 return files
}
