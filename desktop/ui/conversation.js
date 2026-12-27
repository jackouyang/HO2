'use strict'
const conversationFormats=[['markdown','Markdown'],['latex','LaTeX'],['pdf','PDF'],['json','JSON']]
Object.assign(paths,{
 pin:'M8 3h8l-1 7 4 4H5l4-4zM12 14v8',
 trash:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
 restore:'M3 10a9 9 0 1 1 2 8M3 4v6h6',
 rename:'M13 6l5 5M4 20l5-1L21 7l-5-5L4 14z',
 exportFile:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
 copyItem:'M9 9h11v12H9zM5 15H3V3h11v2',
 chain:'M9 15l6-6M7 12l-2 2a4 4 0 0 0 6 6l3-3M17 12l2-2a4 4 0 0 0-6-6l-3 3',
 next:'M9 6l6 6-6 6'
})

function printableConversation(v){
 const paper=el('article');paper.id='printThread'
 const brand=el('header')
 brand.append(el('strong','HO2 Agent'),el('span','对话记录  /  '+v.turns.length+' 轮'))
 paper.append(brand,el('h1',v.title,'paperTitle'))
 v.turns.forEach((t,i)=>{
  const section=el('section')
  section.append(el('h2','第 '+(i+1)+' 轮   /   提问'),el('div',t.question,'paperQuestion'))
  if(t.attachment)section.append(el('h3','附件 · '+t.attachment.name),el('pre',t.attachment.text))
  section.append(el('h3','回答'),answer(t.answer||''))
  if(t.error)section.append(el('h3','错误'),el('div',t.error,'paperQuestion'))
  paper.append(section)
 })
 return paper
}
let savingConversation=false
async function saveConversation(id,format){
 if(savingConversation)throw Error('正在保存上一份对话，请稍候')
 savingConversation=true
 let paper
 try{
  const v=await rpc('export',{id,format})
  if(format==='pdf'){
   paper=printableConversation(v)
   document.body.append(paper)
   await document.fonts.ready
  }
  return await rpc('saveTranscript',{format,stem:v.stem,text:v.text})
 }finally{paper?.remove();savingConversation=false}
}

function renameConversation(t){
 modal('重命名对话')
 const title=field('对话名称','input',t.title)
 title.maxLength=100
 const save=btn('保存',async()=>{
  const name=title.value.trim()
  if(!name){title.focus();return}
  await rpc('manage',{id:t.id,action:'rename',title:name})
  if(threadMeta?.root===t.root||T?.id===t.id){
   if(threadMeta)threadMeta.title=name
   $('where').textContent=name
  }
  close()
 },'primary')
 title.oninput=()=>{save.disabled=!title.value.trim()}
 title.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();save.click()}}
 actions.append(btn('取消',close,'outline'),save)
 title.focus();title.select()
}

async function copyConversation(id,kind){
 const text=kind==='markdown'?(await rpc('export',{id,format:'markdown'})).text:(await rpc('threadLink',{id}))[kind]
 await rpc('copy',{text})
 notify(({url:'已复制对话链接，可粘贴到本机工作台打开',path:'已复制工作目录',markdown:'已复制整段对话的 Markdown'})[kind])
}
let dismissConversation=()=>{}
function bindConversationMenu(b,t){
 b.dataset.thread=t.id
 b.setAttribute('aria-haspopup','menu')
 b.oncontextmenu=e=>{
  e.preventDefault()
  openConversationMenu(b,t,e.clientX,e.clientY)
 }
 b.onkeydown=e=>{
  if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')){
   e.preventDefault()
   const r=b.getBoundingClientRect()
   openConversationMenu(b,t,r.left+46,r.top+14)
  }
 }
}
function openConversationMenu(anchor,t,x,y){
 dismissConversation()
 const controller=new AbortController(),signal=controller.signal
 const container=el('div');container.id='conversationMenu'
 document.body.append(container)
 anchor.classList.add('menuTarget')
 const stop=dismissConversation=(focus=false)=>{
  controller.abort();container.remove();anchor.classList.remove('menuTarget')
  dismissConversation=()=>{}
  if(focus&&anchor.isConnected)anchor.focus({preventScroll:true})
 }
 function menu(name){
  const node=el('div','','threadMenu')
  node.setAttribute('role','menu');node.setAttribute('aria-label',name)
  container.append(node);return node
 }
 const rootMenu=menu('对话操作')
 let child,parent
 function collapse(){
  child?.remove();child=null;parent?.setAttribute('aria-expanded','false');parent=null
 }
 function place(node,left,top){
  const r=node.getBoundingClientRect()
  node.style.left=Math.max(6,Math.min(left,innerWidth-r.width-6))+'px'
  node.style.top=Math.max(6,Math.min(top,innerHeight-r.height-6))+'px'
 }
 function action(node,key,label,ico,fn,hint){
  const b=btn(label,async()=>{stop();await fn()},'',ico)
  b.dataset.action=key;b.setAttribute('role','menuitem');b.tabIndex=-1
  if(hint)b.append(el('span',hint,'menuExt'))
  if(node===rootMenu)b.onmouseenter=collapse
  node.append(b)
  return b
 }
 function branch(key,label,ico,fill){
  const b=el('button')
  b.dataset.action=key;b.setAttribute('role','menuitem');b.tabIndex=-1
  b.setAttribute('aria-haspopup','menu');b.setAttribute('aria-expanded','false')
  b.append(icon(ico),el('span',label),icon('next'));rootMenu.append(b)
  function expand(){
   if(parent===b)return
   collapse()
   child=menu(label);parent=b;b.setAttribute('aria-expanded','true');fill(child)
   const rect=rootMenu.getBoundingClientRect(),width=child.offsetWidth
   place(child,rect.right+width+6<innerWidth?rect.right-2:rect.left-width+2,b.getBoundingClientRect().top-6)
  }
  b.onmouseenter=expand
  b.onclick=()=>{expand();child.firstElementChild.focus({preventScroll:true})}
 }
 if(!t.trashed)action(rootMenu,'rename','重命名','rename',()=>renameConversation(t))
 branch('export','导出为','exportFile',node=>{
  node.title=(t.count||1)+' 轮 · 导出包含对话及文本附件'
  for(const [key,label] of conversationFormats){
   const ext=({markdown:'md',latex:'tex',pdf:'pdf',json:'json'})[key]
   action(node,'export-'+key,label,'file',async()=>{
    const saved=await saveConversation(t.id,key)
    if(saved)notify('已保存到 '+saved)
   },'.'+ext)
  }
 })
 branch('copy','复制','copyItem',node=>{
  action(node,'copy-url','复制对话链接','chain',()=>copyConversation(t.id,'url'))
  action(node,'copy-markdown','复制为 Markdown','code',()=>copyConversation(t.id,'markdown'))
  action(node,'copy-path','复制工作目录','folder',()=>copyConversation(t.id,'path'))
 })
 if(!t.trashed)action(rootMenu,'pin',t.pinned?'取消置顶':'置顶','pin',()=>rpc('manage',{action:'pin',id:t.id}))
 action(rootMenu,'trash',t.trashed?'恢复对话':'移至回收站',t.trashed?'restore':'trash',async()=>{
  await rpc('manage',{action:'trash',id:t.id})
  if(T?.id===t.id||threadMeta?.root===t.root||latest===t.id){
   if(t.trashed){trash=false;$('trash').textContent='回收站';await showTask(t.id)}
   else {
    const text=$('question').value
    newTask()
    if(text)draft(text)
   }
  }
  notify(t.trashed?'已恢复对话':'对话已移至回收站')
 })
 const outside=e=>{if(!container.contains(e.target))stop()}
 document.addEventListener('pointerdown',outside,{capture:true,signal})
 document.addEventListener('contextmenu',outside,{capture:true,signal})
 window.addEventListener('resize',()=>stop(),{signal})
 window.addEventListener('blur',()=>stop(),{signal})
 $('recent').addEventListener('scroll',()=>stop(),{signal})
 document.addEventListener('keydown',e=>{
  if(e.key==='Tab'){stop(true);return}
  const focused=document.activeElement
  if(e.key==='Escape'||e.key==='ArrowLeft'){
   if(child){const b=parent;collapse();b.focus({preventScroll:true})}else stop(true)
  }else if(e.key==='ArrowRight'&&focused.hasAttribute('aria-haspopup'))focused.click()
  else if(['ArrowUp','ArrowDown','Home','End'].includes(e.key)){
   const list=focused.parentElement===child?child:rootMenu
   if(list===rootMenu)collapse()
   const items=Array.from(list.children),i=items.indexOf(focused)
   const next=e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length
   items[next].focus({preventScroll:true})
  }else return
  e.preventDefault();e.stopPropagation()
 },{capture:true,signal})
 place(rootMenu,x,y)
 rootMenu.firstElementChild.focus({preventScroll:true})
}

async function openConversationLink(url){
 if(S.busy||starting||dialog.open)throw Error('请先结束当前操作，再打开对话链接')
 const link=await rpc('resolveThread',{url})
 if(link.projectId!==S.project.id){
  if(attachment)throw Error('请先处理未发送的附件，再切换项目')
  await switchTo({id:link.projectId})
 }else if(attachment)throw Error('请先处理未发送的附件，再打开对话链接')
 if(input.value.trim()===url){input.value='';await saveDraft()}
 trash=link.trashed;$('trash').textContent=trash?'全部对话':'回收站';$('findChat').value=''
 await showTask(link.id)
}
input.addEventListener('paste',e=>{
 const text=e.clipboardData?.getData('text/plain').trim()
 if(input.value||!/^qset-agent:\/\/thread\/[a-f0-9-]+\/?$/i.test(text))return
 e.preventDefault();guard(()=>openConversationLink(text))()
})
input.addEventListener('keydown',e=>{
 const url=input.value.trim()
 if(e.key!=='Enter'||e.isComposing||composing||e.keyCode===229||e.shiftKey||!/^qset-agent:\/\//i.test(url))return
 e.preventDefault();e.stopImmediatePropagation()
 if(!e.repeat)guard(()=>openConversationLink(url))()
},{capture:true})
