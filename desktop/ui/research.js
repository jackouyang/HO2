'use strict'
;(()=>{
 const make=(tag,title='',cls='')=>{const n=document.createElement(tag);n.textContent=title;n.className=cls;return n}
 const standalone=document.getElementById('standalone')
 function mount(root,call,copy,openLink){
  const tabs=make('div','','rdTabs'),panel=make('div','','rdPanel'),message=make('div','','rdMessage'),head=make('div','','rdHead')
  let state,section='new',serial=0,taskDraft=''
  const tell=(s='')=>message.textContent=s
  const button=(label,fn,cls='')=>{
   const b=make('button',label,cls)
   b.onclick=async()=>{tell();b.disabled=true;try{await fn()}catch(e){tell(e.message)}finally{b.disabled=false}}
   return b
  }
  const field=(title,input)=>{const label=make('label',title,'rdField');label.append(input);return label}
  const select=(opts,value)=>{
   const s=make('select')
   for(const [key,label] of opts)s.add(new Option(label,key))
   if(value!==undefined)s.value=value
   return s
  }
  function form(){
   const q=make('textarea');q.placeholder='例如：跨语言信息检索中，稠密检索与关键词检索的效果有何差异？';q.rows=3;q.id='researchTopic'
   q.value=taskDraft;q.oninput=()=>taskDraft=q.value
   const kind=select([['research','公开学术研究 · 摘要'],['fulltext','全文研究 · 开放 PDF'],['library','只查本项目文献库'],['chat','本地文字任务'],['index','建立完整向量索引']]),skill=make('select')
   const year=make('input');year.type='number';year.placeholder='不限';year.min='1000'
   const schedule=select([['now','空闲时开始'],['once','指定时间'],['daily','每日重复']])
   const when=make('input'),timeLabel=field('本地时间',when)
   schedule.onchange=()=>{
    timeLabel.hidden=schedule.value==='now';when.type=schedule.value==='daily'?'time':'datetime-local'
    const date=new Date();if(date.getHours()>=22)date.setDate(date.getDate()+1)
    when.value=schedule.value==='daily'?'22:00':date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0')+'T22:00'
   }
   schedule.onchange()
   const cloud=select([['','仅本地模型'],['codex','必要时用 Codex'],['claude','必要时用 Claude Code']])
   const confirm=make('input');confirm.type='checkbox'
   const consent=make('label','','rdConsent')
   consent.append(confirm,make('span','允许本任务在引用不足时向所选官方 CLI 外发公开主题、报告及引文。每日任务会重复授权。最多一次 / 任务，受全局额度限制。'))
   cloud.onchange=()=>{consent.hidden=!cloud.value;confirm.checked=false}
   const hint=make('p','','rdHint')
   const run=button('开始自主研究',async()=>{
    if(kind.value!=='index'&&!q.value.trim())throw Error('请先填写主题')
    if(cloud.value&&!confirm.checked)throw Error('请明确授权顾问，或选择仅本地模型')
    if(schedule.value!=='now'&&!when.value)throw Error('请设置时间')
    const reply=await call('add',{kind:kind.value,topic:kind.value==='index'?'建立完整向量索引':q.value.trim(),online:['research','fulltext'].includes(kind.value),download:kind.value==='fulltext',from:year.disabled?null:Number(year.value)||null,skill:skill.value,daily:schedule.value==='daily'?when.value:null,due:schedule.value==='once'?new Date(when.value).getTime():undefined,advisor:cloud.value||null,authorize:confirm.checked})
    taskDraft='';state=reply;go('jobs')
   },'primary')
   run.id='rdSubmit'
   kind.onchange=()=>{
    const full=kind.value==='fulltext',pub=kind.value==='research'||full
    skill.replaceChildren()
    if(kind.value==='chat')skill.add(new Option('按要求处理','plain'))
    for(const s of state.skills.filter(s=>!s.disabled&&(!full||!s.provider||s.provider==='OpenAlex')&&(kind.value==='chat'?s.kind==='chat':s.kind!=='chat')))skill.add(new Option(s.name,s.id))
    year.disabled=!pub;cloud.disabled=full||!pub||!!standalone||!state.maxDaily;cloud.value='';cloud.onchange()
    q.maxLength=pub?220:900
    q.disabled=skill.disabled=kind.value==='index'
    hint.textContent=pub?'开始后会向 OpenAlex、Crossref 或 Europe PMC 发送主题相关检索词。自动筛选、收录摘要、生成报告与核验引文。请勿输入私密内容。':'不联网检索，不调用执行工具。'+(kind.value==='library'?'使用本项目已保存的资料。':'只向本机模型发送任务文字与技能模板。')
    run.textContent=pub?'允许检索并加入队列':'加入本地队列'
    run.disabled=full&&!state.encoder
    if(full){
     hint.textContent=state.encoder?'向 OpenAlex 或 Crossref 发送检索词，语言研究另查 ACL Anthology。下载开放 PDF，向 Crossref 或 DataCite 核对 DOI。本地生成 HTML、BibTeX 和 PDF（需 Chrome 或 Edge）。定时任务每次联网，请勿输入私密内容。':'请先按“资源与额度”说明安装本地向量和 PDF 组件。'
     run.textContent='允许检索并下载开放全文'
    }
    if(kind.value==='index')hint.textContent='分批编码全部文献，跳过未修改的片段。只使用 CPU，无需加载对话模型。'
   }
   kind.onchange()
   const grid=make('div','','rdGrid')
   grid.append(field('任务类型',kind),field('技能',skill),field('起始年',year),field('运行安排',schedule),timeLabel,field('顾问策略',cloud))
   panel.append(field('研究问题或任务',q),grid,consent,hint,run,make('p','仅在应用运行且本机模型已连接时执行。任务串行处理，大型任务建议安排在 22:00 后。','rdHint'))
   if(standalone){
    const add=make('input');add.type='file';add.accept='.pdf,.txt,.md,.csv,.tsv'
    add.onchange=async()=>{
     try{
      const f=add.files[0];if(!f)return
      if(f.size>8388608)throw Error('文件超过 8 MiB')
      const bytes=new Uint8Array(await f.arrayBuffer())
      let text='';for(let i=0;i<bytes.length;i+=16384)text+=String.fromCharCode(...bytes.subarray(i,i+16384))
      const title=await call('import',{name:f.name,base64:btoa(text)})
      kind.value='library';kind.onchange();tell('已导入 · '+title)
     }catch(e){tell(e.message)}
    }
    panel.append(field('本地导入 PDF / TXT / MD / CSV / TSV',add))
   }
  }
  function jobs(){
   if(!state.jobs.length)panel.append(make('p','还没有任务。创建研究后可以关闭此面板，稍后回来查看报告。','rdHint'))
   const names={waiting:'排队',running:'进行中',done:'完成',failed:'未完成',paused:'已暂停',cancelled:'已取消'}
   for(const j of state.jobs){
    const row=make('section','','rdJob'),line=make('div','','rdLine')
    line.append(make('b',names[j.status]),make('strong',j.topic))
    row.append(line,make('p',j.step),make('small',[new Date(j.due).toLocaleString(),j.daily?'每日 '+j.daily:'',j.skill.name,j.model,j.advisor,j.meter?j.meter.tokens+' tokens':''].filter(Boolean).join(' · ')))
    const ops=make('div','','rdLine')
    if(j.status==='done')ops.append(button('查看报告',async()=>report(await call('report',{id:j.id}),j.id),'primary'))
    const op=(label,action)=>button(label,async()=>{state=await call(action,{id:j.id});go('jobs')})
    if(['waiting','running'].includes(j.status))ops.append(op('暂停','pause'))
    if(['paused','failed'].includes(j.status))ops.append(op('继续','resume'))
    if(!['done','cancelled'].includes(j.status))ops.append(op('取消','cancel'))
    else ops.append(op('从列表移除','remove'))
    row.append(ops);panel.append(row)
   }
  }
  function report(r,id){
   section='report';serial++
   panel.replaceChildren(button('返回队列',()=>go('jobs')),make('h2',r.topic))
   if(r.files?.length){
    const actions=make('div','','rdLine')
    for(const file of r.files){
     const name=file.split('.').pop().toUpperCase()
     actions.append(button((standalone?'下载 ':'复制路径 · ')+(name==='BIB'?'BibTeX':name),async()=>{
      if(!standalone){await copy(r.path.replace(/report\.md$/,file));tell('已复制 '+name+' 路径');return}
      const raw=atob(await call('publication',{id,file}))
      const url=URL.createObjectURL(new Blob([Uint8Array.from(raw,x=>x.charCodeAt(0))],{type:'application/octet-stream'}))
      const a=make('a');a.href=url;a.download=file;a.click()
      setTimeout(()=>URL.revokeObjectURL(url),30000)
     }))
    }
    panel.append(actions)
   }
   panel.append(make('small',[r.profile.label,r.model,r.meter.tokens+' tokens',r.sources?.retrieval.method].filter(Boolean).join(' · ')))
   if(r.audit.notes.length)panel.append(make('p',r.audit.notes.join(' · '),'rdMessage'))
   const render=text=>{const n=make('div',text,'rdAnswer');if(!standalone&&window.StudioRichText)window.StudioRichText.renderInto(n,text);return n}
   if(r.screening?.verified!==undefined){
    const s=r.screening
    panel.append(make('p','获取全文 '+s.papers+' 篇 · 复核通过 '+s.verified+' 篇 · 正文引用 '+r.audit.cited+' 篇','rdHint'))
    const body=make('div','','rdAnswer')
    const blocks=r.sections?.length?[...(r.lead?[{name:r.zh?'摘要':'Abstract',text:r.lead}]:[]),...r.sections]:[{text:r.answer}]
    for(const block of blocks){
    if(block.name)body.append(make('h3',block.name))
    for(const token of block.text.split(/(\[\d+\])/g)){
     if(!/^\[\d+\]$/.test(token)){body.append(document.createTextNode(token));continue}
     body.append(button(token,()=>{
      const row=panel.querySelector('[data-evidence="'+token.slice(1,-1)+'"]')
      if(row){row.open=true;row.querySelector('summary').focus();row.scrollIntoView({block:'center'})}
     },'rdCite'))
    }
    }
    panel.append(body)
   }else panel.append(render(r.answer))
   if(r.review?.answer)panel.append(make('h3','独立复核 · '+r.review.kind),render(r.review.answer))
   if(r.sources){
    const s=r.sources,v=s.retrieval
    panel.append(make('h3','原始证据 · '+s.items.length+' 处摘录'),make('p',(v.reason||('向量覆盖 '+v.indexed+'/'+v.total+' · 缓存命中 '+v.cacheHits))+'。编号只用于定位，请对照原文核实。','rdHint'))
    for(const i of s.items){
     const d=make('details')
     d.dataset.evidence=String(i.id)
     d.append(make('summary','['+i.id+'] '+i.name),make('small',[i.year,i.venue,i.authors,i.location].filter(Boolean).join(' · ')),make('p',i.text))
     if(i.registry)d.append(make('small',i.registry+' · DOI '+i.doi),make('p','原文定位 · '+i.anchor,'rdHint'))
     if(i.rank)d.append(make('p','关键词排名 '+(i.rank.lex||'—')+' · 向量排名 '+(i.rank.vec||'—')+' · 相似度 '+(i.rank.cosine??'—'),'rdHint'))
     if(i.url)d.append(button('打开原文',()=>openLink(i.url)))
     panel.append(d)
    }
   }
   const log=make('details')
   log.append(make('summary','运行与检索记录'),make('pre',r.log.join('\n')))
   panel.append(log,make('p',r.path,'rdHint'),button('复制报告文件路径',async()=>{await copy(r.path);tell('已复制路径')}))
   panel.parentElement.scrollTop=0
  }
  function skills(){
   const text=make('textarea');text.rows=5;text.value=JSON.stringify({id:'evidence-map',name:'证据表',kind:'research',provider:'OpenAlex',expand:'meta analysis',format:'用表格列出样本、方法、结论、局限和编号。'},null,2)
   const file=make('input');file.type='file';file.accept='.json';file.onchange=async()=>{if(file.files[0]?.size<=8192)text.value=await file.files[0].text();else tell('请选择小于 8 KiB 的 JSON 文件')}
   panel.append(make('p','插件由 JSON 描述。研究插件可指定索引、排除词、检索扩展词和输出格式。文字插件使用 chat 类型。不会执行第三方脚本。','rdHint'))
   for(const item of state.skills){
    const row=make('details')
    row.append(make('summary',item.name+' · '+(item.project?(item.disabled?'已停用':'已启用'):'内置')),make('pre',JSON.stringify(item,null,2)))
    if(item.project)for(const [op,name] of [['toggle',item.disabled?'启用':'停用'],['uninstall','卸载']])row.append(button(name,async()=>{state=await call(op,{id:item.id});go('skills')}))
    panel.append(row)
   }
   panel.append(field('导入或编辑插件',file),text,button('安装到当前项目',async()=>{state=await call('install',{manifest:JSON.parse(text.value)});go('skills')},'primary'))
  }
  function settings(){
   const preset=select([['auto','自动识别'],['v8','8 GB 独显'],['v12','12 GB 独显'],['m16','Apple 16 GB 统一内存'],['balanced','标准']],state.preset)
   const count=select(Array.from({length:6},(_,i)=>[String(i),i+' 次 / 日']),String(state.maxDaily))
   const chars=make('input');chars.type='number';chars.min=1000;chars.max=12000;chars.value=state.maxChars
   const g=make('div','','rdGrid')
   g.append(field('研究资源配置',preset))
   if(!standalone)g.append(field('自动复核总上限',count),field('单次最多外发字符',chars))
   const p=state.policy
   panel.append(g,make('p',p.label+' · 上下文上限 '+p.context+' · 单轮输出 '+p.output+' · 证据预算 '+p.evidence+' · CPU 编码 '+p.threads+' 线程 · 批量 '+p.batch,'rdHint'))
   if(standalone)panel.append(make('p','按硬件总容量预估 · 建议单模型运行。模型由本机服务管理。'),...(state.recommendations||[]).map(m=>make('p',m.repo+' · Q4_K_M · '+(m.bytes/2**30).toFixed(1)+' GiB')))
   if(!standalone)panel.append(make('p','今日已预留 '+state.used+' 次自动复核。设置为 0 可关闭。自动额度按请求和输入字符计，不限制服务商的最终费用。','rdHint'))
   panel.append(button('保存配置',async()=>{state=await call('settings',{preset:preset.value,maxChars:Number(chars.value),maxDaily:Number(count.value)});go('settings')},'primary'))
   if(!state.encoder)panel.append(make('p','未安装本地向量资源。请从安装目录执行 '+(standalone?'python3':'python')+' -I -B desktop/setup-research.py。未安装时仍可使用 BM25。','rdHint'))
  }
  function go(s){
   serial++;section=s;tell();tabs.replaceChildren();panel.replaceChildren()
   for(const [id,label] of [['new','新建研究'],['jobs','任务与报告'],['skills','技能与插件'],['settings','资源与额度']])tabs.append(button(label,()=>go(id),s===id?'selected':''))
   head.textContent=state.policy.label+'　·　'+(state.encoder?'本地向量 + BM25':'关键词检索')+'　·　'+(state.active?'运行中':'空闲')+(state.service?'　·　'+state.service:'')
   ;({new:form,jobs,skills,settings})[s]()
  }
  root.replaceChildren(head,tabs,message,panel)
  root.classList.add('researchLab')
  async function refresh(){
   const seq=++serial
   try{
    const data=await call('list')
    if(seq!==serial||!root.isConnected)return
    const changed=JSON.stringify(state)!==JSON.stringify(data)
    state=data
    if(!section||!tabs.childElementCount)go(data.active?'jobs':'new')
    else if(changed&&section==='jobs')go('jobs')
    else if(changed)head.textContent=data.policy.label+'　·　'+(data.encoder?'本地向量 + BM25':'关键词检索')+'　·　'+(data.active?'运行中':'空闲')
   }catch(e){tell(e.message)}
  }
  void refresh()
  const timer=setInterval(()=>{if(!root.isConnected||!standalone&&!root.closest('dialog[open]'))clearInterval(timer);else if(section==='jobs'||state?.active)void refresh()},1600)
 }
 if(standalone){
  const call=async(action,args)=>{
   const r=await fetch('/action',{method:'POST',headers:{'Content-Type':'application/json','X-HO2':location.hash.slice(1)},body:JSON.stringify({action,...args})})
   const v=await r.json();if(v.error)throw Error(v.error);return v.result
  }
  mount(standalone,call,text=>navigator.clipboard.writeText(text),url=>{if(/^https:\/\/(doi\.org|openalex\.org|europepmc\.org)\//.test(url))window.open(url,'_blank','noopener,noreferrer')})
 }else wire('researchDesk',()=>{
  modal('自主研究',true)
  const root=make('div');body.append(root)
  const project=S.project.id
  mount(root,(action,args)=>rpc('research',{project,action,...args}),text=>rpc('copy',{text}),url=>rpc('openPaper',{url}))
 })
})()
