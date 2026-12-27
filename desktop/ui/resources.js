wire('resources',async()=>{
 const project=S.project.id
 modal('共享资源')
 const pane=el('section','','vaultPanel')
 body.append(pane)
 const run=async sync=>{
  const online=!!pane.querySelector('input')?.checked
  actions.replaceChildren()
  pane.replaceChildren(el('p',sync?'正在校验与补齐依赖…':'正在检查当前项目…'))
  try{
   const r=await rpc(sync?'resourceSync':'resourceStatus',{project,online})
   if(!pane.isConnected)return
   const last=r.report||r.last
   const heading=el('div','','vaultHeading')
   heading.append(el('strong',S.project.name),el('span',r.rows.length+' 项依赖'))
   pane.replaceChildren(heading)
   for(const [name,detail,status] of r.rows.slice(0,100)){
    const row=el('div','','vaultRow'),what=el('div')
    what.append(el('strong',name),el('small',detail))
    row.append(what,el('span',status));pane.append(row)
   }
   if(r.rows.length>100)pane.append(el('small','仅显示前 100 项'))
   if(!r.rows.length)pane.append(el('p','未发现可自动补齐的依赖。'))
   if(last?.items?.length){
    const receipt=el('div','','vaultReceipt')
    receipt.append(el('strong',(sync?'本次同步':'最近同步')+' · '+new Date(last.date).toLocaleString()))
    for(const x of last.items){
     receipt.append(el('div',x.name+(x.version?' '+x.version:'')+' · '+x.origin+' · '+(x.changed.length?'写入 '+x.changed.length+' 项':'无需写入')))
    }
    if(last.backup)receipt.append(el('small','原文件备份 · '+last.backup))
    pane.append(receipt)
   }
   for(const warning of new Set([...r.warnings,...(last?.warnings||[])]))pane.append(el('p',warning,'vaultWarning'))
   const more=el('details')
   more.append(el('summary','本机资源库'),el('small',r.home),el('div','Node '+r.node+(r.npm?' · npm 已检测':'')),el('div','Three.js 缓存 · '+(r.versions.join('、')||'暂无')),el('small','通过 ho2.resources.json 可按 SHA-256 复用共享文件。'))
   if(r.packages?.length)more.append(el('div','npm 恢复记录 · '+r.packages.join('、')))
   pane.append(more)
   if(sync)void loadFiles().catch(()=>{})
   const line=el('label','','checkChoice'),grant=el('input')
   grant.type='checkbox';grant.id='resourceOnline'
   line.append(grant,el('span','本机缺失时允许从 npm 或 jsDelivr 下载'))
   pane.append(line,el('small','仅对本次生效。下载会发送包名和版本。同步将直接补齐项目文件，替换已识别的占位库前自动备份。'))
   const go=btn('同步依赖',()=>run(true),'primary')
   go.id='resourceSync';go.disabled=!r.rows.length||!!S.busy||!!S.engineering?.live
   if(S.engineering?.live)pane.append(el('small','请先结束正在使用项目的工程会话。'))
   actions.append(btn('重新检查',()=>run(false),'outline'),go)
  }catch(e){
   if(!pane.isConnected)return
   pane.replaceChildren(el('p',e.message,'vaultWarning'))
   actions.append(btn('重新检查',()=>run(false),'outline'))
  }
 }
 await run(false)
})
