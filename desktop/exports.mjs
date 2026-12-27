import {transcript,exportStem} from './transcript.mjs'
import {ensure} from './workspace.mjs'

const escape={
 '\\':'\\textbackslash{}','^':'\\textasciicircum{}','~':'\\textasciitilde{}',
 '{':'\\{','}':'\\}','$':'\\$','&':'\\&','%':'\\%','#':'\\#','_':'\\_',
 '<':'\\textless{}','>':'\\textgreater{}'
}
// Treat every conversation field, including TeX snippets, as data.
function literal(text,code=false){
 return String(text??'').replace(/\r\n?/g,'\n').replace(/[\x00-\x08\x0b-\x1f\x7f]/g,'').replaceAll('\t','    ')
 .split('\n').map(line=>{
  let out='',run=0
  for(const c of line){
   if(c===' '){out+=code?'\\hspace*{.52em}\\allowbreak{}':' ';run=0;continue}
   if(++run>24){out+='\\allowbreak{}';run=1}
   out+=Object.hasOwn(escape,c)?escape[c]:c
  }
  return out||'\\strut{}'
 }).join('\\par\n')
}
function formattedAnswer(text){
 const result=[]
 let fence=0
 for(const line of String(text??'').replace(/\r\n?/g,'\n').split('\n')){
  const marker=/^\s*(\x60{3,})(.*)$/.exec(line)
  if(marker&&!fence){
   fence=marker[1].length
   result.push('\\begingroup\\small\\ttfamily\\setlength{\\parskip}{0pt}')
  }else if(marker&&marker[1].length>=fence&&!marker[2].trim()){
   fence=0
   result.push('\\endgroup')
  }else if(fence)result.push(literal(line,true)+'\\par')
  else if(/^#{1,6} +/.test(line))result.push('{\\bfseries '+literal(line.replace(/^#{1,6} +/,''))+'\\par}\\nopagebreak')
  else if(line.trim()){
   const chunks=line.split(/(\*\*[^*]+\*\*|\x60[^\x60]+\x60)/g)
   result.push(chunks.map((s,i)=>i%2===0?(s?literal(s):''):s.startsWith('**')?'\\textbf{'+literal(s.slice(2,-2))+'}':'\\texttt{'+literal(s.slice(1,-1),true)+'}').join('')+'\\par')
  }
 }
 if(fence)result.push('\\endgroup')
 return result.join('\n')
}
export function latex({turns,title}){
 const lines=[String.raw`% !TeX program = xelatex
% UTF-8 | HO2 Agent
\documentclass[UTF8,a4paper,11pt,fontset=fandol]{ctexart}
\usepackage[margin=23mm]{geometry}
\usepackage{xcolor}
\definecolor{accent}{HTML}{006958}
\setlength{\parindent}{0pt}
\setlength{\parskip}{5pt}
\setlength{\emergencystretch}{3em}
\begin{document}
{\color{accent}\sffamily\bfseries HO2 Agent}\par`,
  '{\\LARGE\\bfseries '+literal(title)+'\\par}']
 const block=(label,text,code=false)=>{
  lines.push('\\medskip{\\color{accent}\\bfseries '+literal(label)+'}\\par\\nopagebreak',
   '{'+(code?'\\small\\ttfamily ':'')+literal(text,code)+'\\par}')
 }
 turns.forEach((t,i)=>{
  lines.push('\\section*{第 '+(i+1)+' 轮}')
  block('提问',t.question)
  if(t.attachment)block('附件 · '+t.attachment.name,t.attachment.text,true)
  lines.push('\\medskip{\\color{accent}\\bfseries 回答}\\par\\nopagebreak',formattedAnswer(t.answer))
  if(t.error)block('错误',t.error)
 })
 lines.push('\\end{document}','')
 return lines.join('\n')
}
export function exportThread(view,format){
 ensure(['markdown','latex','json','pdf'].includes(format),'不支持的文件格式')
 const stem=exportStem(view.title)
 if(format==='pdf')return {stem,title:view.title,turns:view.turns.map(({question,answer,attachment,error})=>({question,answer,attachment,error}))}
 return {stem,text:format==='latex'?latex(view):transcript(view.turns,view.title,format)}
}
