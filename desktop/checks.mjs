import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {read,scan,safe,changes,signature,nodeTest,save} from './workspace.mjs'
import {evaluate} from './support/test-host.mjs'
const hidden=[
 ['.config.json','json'],['file.',''],['',''],['.env',''],['A.JpEg','jpeg'],['a.b.CsV','csv'],['无扩展',''],['README.md','md']
]
export function check(dir,{demo=false,final=false,nativeTests=false}={}){
 const work=join(dir,'work'),delta=changes(dir),stamp=signature(delta)
 const rows=[],entries=scan(work).names
 function record(name,ok,error=''){rows.push({name,ok,error:String(error).slice(0,350)})}
 for(const {key,after} of delta){
  if(key.endsWith('.json')){
   try{JSON.parse(after);record(key+' · JSON',true)}catch(e){record(key,false,e.message)}
  }else if(/\.[cm]?js$/.test(key)){
   const kind=key.endsWith('.cjs')?'commonjs':'module'
   const p=spawnSync(process.execPath,['--check','--input-type='+kind,'-'],{input:after,encoding:'utf8',cwd:work,timeout:4000,windowsHide:true,env:{SystemRoot:process.env.SystemRoot,TEMP:work,TMP:work}})
   record(key+' · 语法',p.status===0,p.stderr||p.error||'')
  }
 }
 const syntax=rows.length
 const sets=entries.filter(k=>k.endsWith('.qtest.js'))
 if(sets.length>24)throw Error('超过 24 组测试，请选择项目子目录')
 function execute(key,name,suite){
  if(!entries.includes(key))return record(name,false,'找不到 '+key)
  const r=evaluate(read(safe(work,key)),suite)
  if(r.error||!r.pass?.length&&!r.fail?.length)return record(name,false,r.error||'缺少断言')
  for(const title of r.pass)record(name+' · '+title,true)
  for(const f of r.fail)record(name+' · '+f.name,false,f.error)
 }
 for(const k of sets)execute(k.replace(/\.qtest\.js$/,'.js'),k,read(safe(work,k)))
 const native=nativeTests?scan(join(dir,'base')).names.filter(nodeTest):[]
 let run
 if(native.length){
  const args=['--permission','--allow-fs-read='+work,'--test','--test-isolation=none','--test-reporter=tap',...native.map(k=>'./'+k)]
  const env={SystemRoot:process.env.SystemRoot,TEMP:work,TMP:work,HOME:work,USERPROFILE:work,NO_COLOR:'1'}
  const p=spawnSync(process.execPath,args,{cwd:work,windowsHide:true,env,timeout:12000,maxBuffer:512*1024,encoding:'utf8'})
  const output=String(p.stdout||'')+'\n'+String(p.stderr||p.error||'')
  run={command:'node '+args.map(a=>a.replace(work,'.')).join(' '),exit:p.status,output:output.slice(-6000)}
  let found=0
  for(const line of output.split(/\r?\n/)){
   const hit=/^(not ok|ok) \d+ - (.*)/.exec(line)
   if(!hit||/ # (?:SKIP|TODO)\b/i.test(line))continue
   found++
   record('Node · '+hit[2].slice(0,150),hit[1]==='ok',hit[1]==='ok'?'':output.slice(output.indexOf(line),output.indexOf(line)+350))
  }
  run.tests=found
  if(!found||p.status!==0&&rows.every(r=>r.ok))record('Node 测试进程',false,output.trim().slice(0,330)||'未取得有效测试结果')
 }
 if(demo&&final)execute('extension.js','独立验收',hidden.map(([arg,value],i)=>'test("边界 '+(i+1)+'",()=>equal(extension('+JSON.stringify(arg)+'),'+JSON.stringify(value)+'))').join('\n'))
 const ok=rows.every(t=>t.ok)&&signature(changes(dir))===stamp
 const tests=rows.length-syntax
 const result={ok,rows,tests,syntax,stamp,run,passed:rows.filter(t=>t.ok).length}
 if(!final&&delta.length&&ok&&tests>0)save(join(dir,'checkpoint.json'),{stamp,delta})
 return result
}
export function evidence(r){
 return !r.rows.length?'未配置自动测试，请明确说明未验证范围。':(r.ok?'PASS ':'FAIL ')+r.passed+'/'+r.rows.length+'，语法检查 '+r.syntax+' 项，功能测试 '+r.tests+' 项。\n'+r.rows.filter(x=>!x.ok).slice(0,4).map(x=>x.name+' '+x.error).join('\n')
}
