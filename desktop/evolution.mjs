import {join} from 'node:path'
import {existsSync} from 'node:fs'
import {save,hash,json,ensure} from './workspace.mjs'
import {parseCsv,auditCsv} from './csv-audit.mjs'

// No generated executable code. Programs are conjunctions of these fixed predicates.
const features={
 header:m=>JSON.stringify(m[0]),
 count:m=>m.length,
 keys:m=>JSON.stringify(m.slice(1).map(r=>r[0]).sort()),
 records:m=>JSON.stringify(m.slice(1).map(r=>JSON.stringify(r)).sort())
}
function accepts(program,rows,expected){
 return program.every(k=>features[k](rows)===features[k](expected))
}
export function checkRecipe(program,text,expected){
 try{return accepts(program,parseCsv(text),expected)}catch{return false}
}
// Generate counterexamples from this project's actual, accepted result.
export function synthesize(matrix){
 const [head,a,...rest]=matrix
 ensure(rest.length>0,'样本不足')
 const changed=[...a]
 changed[changed.length-1]+='!'
 const faults=[
  [head,...rest], [head,a,a,...rest], [[...head,'!'],a,...rest],
  [head,changed,...rest], [head,a,...rest.slice(1),a]
 ].filter(x=>!accepts(['header','records'],x,matrix))
 const positive=[head,...rest,a]
 const candidates=Object.keys(features)
 let remaining=faults,program=[]
 while(remaining.length){
  const scored=candidates.filter(k=>accepts([k],positive,matrix)).map(k=>({
   k,miss:remaining.filter(x=>accepts([k],x,matrix))
  })).sort((a,b)=>a.miss.length-b.miss.length)
  ensure(scored[0]?.miss.length<remaining.length,'不能隔离故障')
  program.push(scored[0].k)
  remaining=scored[0].miss
 }
 return {program,mutations:faults.length}
}

// Independent of the training fixture. Valid duplicates, reorder and BOM must survive.
export function holdout(check){
 const H='id,name,score', R='1,张三,90', U='2,"李,四",85'
 const expected=[['id','name','score'],['1','张三','90'],['1','张三','90'],['2','李,四','85']]
 const cases=[
  [true,[H,R,R,U].join('\n')],[true,'\ufeff'+[H,U,R,R].join('\r\n')],[true,[H,R,U,R,''].join('\n')],
  [false,[H,R,R,R].join('\n')],[false,[H,R,U].join('\n')],[false,[H,R,R,R,U].join('\n')],
  [false,[H,R,R,U+'0'].join('\n')],[false,['id,score,name',R,R,U].join('\n')],
  [false,[H,R,R,'2,"李,四,85'].join('\n')]
 ]
 let misses=0,falseAlarms=0,baselineMisses=0
 for(const [valid,text] of cases){
  const pass=check(text,expected)
  if(!valid&&pass)misses++
  if(valid&&!pass)falseAlarms++
  try{if(!valid&&parseCsv(text).length===expected.length)baselineMisses++}catch{}
 }
 return {total:cases.length,misses,falseAlarms,baselineMisses}
}
const file=data=>join(data,'capabilities','csv-v1.json')
const approved=r=>r.total>0&&!r.falseAlarms&&!r.misses&&r.misses<r.baselineMisses
const trials=p=>holdout((t,e)=>checkRecipe(p,t,e))
export function capability(data){
 try{
  if(!existsSync(file(data)))return null
  const {digest,...pkg}=json(file(data))
  ensure(pkg.version===1&&pkg.enabled===true&&hash(JSON.stringify(pkg))===digest,'版本不匹配')
  ensure(Array.isArray(pkg.program)&&pkg.program.length<=4&&pkg.program.every(k=>Object.hasOwn(features,k)),'未知规则')
  ensure(approved(trials(pkg.program)),'迁移测试失败')
  return {...pkg,digest}
 }catch{return null}
}
export function disableCapability(data){
 save(file(data),{version:1,enabled:false})
}
export function enableLearning(data){
 if(paused(data))save(file(data),{version:1,enabled:true,learning:true})
}
export function paused(data){
 if(!existsSync(file(data))||capability(data))return false
 try{const p=json(file(data));return !(p.version===1&&p.enabled===true&&p.learning===true)}catch{return true}
}
export function learn(data,plan,run,text,history){
 const start=performance.now()
 const before=capability(data)
 if(paused(data))return {state:'已暂停'}
 ensure(!run.issues.length&&!run.pending.length&&run.plan===plan.id&&run.views.length===2,'验收未完成')
 const expected=plan.csv.expected
 ensure(auditCsv(text,expected).ok,'缺少正确样本')
 if(plan.csv.recipe){
  ensure(before?.digest===plan.csv.recipe.digest,'能力已变更')
  return {state:'已复用',...before,transferred:before.origin!==plan.csv.origin}
 }
 if(before)return {state:'已保留',...before}
 const {program,mutations}=synthesize(parseCsv(text))
 const result=trials(program)
 const failures=[...new Set(history.flatMap(r=>r.views.map(v=>v.actions[0]?.audit?.code)).filter(x=>x&&x!=='ok'))]
 const pkg={version:1,origin:plan.csv.origin,enabled:true,program,mutations,failures,result,
  revision:run.revision,created:Date.now(),ms:Math.ceil(performance.now()-start)}
 if(!approved(result)||pkg.ms>250)return {state:'未晋升',...pkg}
 const digest=hash(JSON.stringify(pkg))
 save(file(data),{...pkg,digest})
 return {state:'新能力已启用',...pkg,digest}
}
