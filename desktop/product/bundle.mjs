import {join} from 'node:path'
import {readFileSync,existsSync} from 'node:fs'
import {ensure,hash,safe,textFile,directory,allowed} from '../workspace.mjs'
import {readImports,verifiedBrowserFile} from '../resources/three.mjs'
import {compile} from './team.mjs'

export function intake(root){
 ensure(directory(root)===root,'项目路径已变化')
 const inputs={}
 function read(key){
  const text=textFile(safe(root,key))
  inputs[key]=hash(text)
  return text
 }
 let html=read('index.html'),source='',usesThree=false
 const imports=readImports(html)
 ensure(!Object.keys(imports).some(x=>x!=='three'&&!x.startsWith('three/')),'仅支持已知本地库')
 let credit=''
 if(imports.three){
  const key=imports.three.replace(/^\.\//,'')
  const bytes=verifiedBrowserFile(root,key)
  ensure(bytes,'请先校验 Three.js')
  inputs[key]=hash(bytes)
  const lic=key.split('/')[0]+'/THREE-LICENSE.txt'
  credit=readFileSync(join(root,lic),'utf8')
  ensure(credit.length<5000&&!credit.includes('<'),'无效许可证')
  inputs[lic]=hash(credit)
  usesThree=true
  html=html.replace(/<script\b[^>]*\btype\s*=\s*["']importmap["'][^>]*>[\s\S]*?<\/script\s*>/i,()=>
   '<script type="importmap">'+JSON.stringify({imports:{three:'data:text/javascript;base64,'+bytes.toString('base64')}})+'</script>')
 }
 const local=s=>s.replace(/^\.\//,'')
 const resources=[]
 html=html.replace(/<link\b[^>]*\bhref=["']([^"']+)["'][^>]*>/gi,(all,url)=>{
  ensure(/\.css$/i.test(url)&&/stylesheet/i.test(all),'存在不支持的外部资源')
  const css=read(local(url))
  ensure(!/<\/style/i.test(css),'样式含非法结束符')
  resources.push(css)
  return '<style>'+css+'</style>'
 }).replace(/<script\b([^>]*?)\bsrc=["']([^"']+)["']([^>]*)>\s*<\/script>/gi,(_,a,url,b)=>{
  ensure(/\.m?js$/i.test(url),'不支持脚本来源')
  const code=read(local(url))
  ensure(!/<\/script/i.test(code),'脚本含非法结束符')
  source+=code+'\n'
  return '<script '+a+' '+b+'>'+code+'</script>'
 })
 ensure(/<\/body>/i.test(html),'缺少 HTML 正文')
 const template=html.replace(/data:text\/javascript;base64,[\w+/=]+/g,'three-local')
 return {inputs,stamp:hash(JSON.stringify(inputs)),source:source+'\n'+template.slice(0,14000)+'\n'+resources.join('\n').slice(0,6000),html,credit,usesThree}
}
export function bundle(input,team){
 const {design={},sources,planData}=team
 const key=design.global||''
 ensure(!key||/^[a-zA-Z][a-zA-Z0-9_]*$/.test(key),'无效初始化入口')
 const prefix=input.usesThree?'import * as THREE from "three";\n':'const THREE=undefined;\n'
 const lines=planData.jobs.map(({id})=>compile(id,sources[id]))
 const calls=planData.jobs.map(({id})=>'ho2_'+id+'(app,THREE);')
 const fn=prefix+lines.join('\n')+'\nwindow.addEventListener("DOMContentLoaded",()=>{\nconst app=window'+(key?'.'+key:'')+';\n'+calls.join('\n')+'\n},{once:true});'
 const insertion='<script type="module">\n'+fn+'\n</script>\n<template>'+input.credit+'</template>'
 const html=input.html.replace(/<\/body>/i,()=>insertion+'</body>')
 ensure(Buffer.byteLength(html)<4*1024*1024,'交付包过大')
 return html
}
