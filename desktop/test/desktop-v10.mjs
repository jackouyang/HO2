import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {runInNewContext} from 'node:vm'
import {automatic,parseChoice,directLaunch} from '../auto-desktop.mjs'
import {orderOf,verifyTotal,csvInput} from '../office.mjs'
import {resolveWindow,resolveIntent} from '../app-selection.mjs'
const intent=runInNewContext(readFileSync(new URL('../ui/desktop-intent.js',import.meta.url),'utf8')+'\nisComputerGoal')
const a={app:'notepad',title:'甲项目 · 日报',hwnd:1},b={app:'notepad',title:'乙项目 · 日报',hwnd:2}
// Local Q4 test cases with explicit ambiguity and CJK coverage.
test('wrong type, empty or short window names do not select anything',()=>{
 for(const h of [null,42,undefined,'','  ','a'])assert.equal(resolveWindow(h,[a]),null)
 assert.equal(resolveWindow('abc',null),null)
})
test('literal punctuation, Unicode width, process names, whitespace and CJK',()=>{
 assert.equal(resolveWindow('甲项目',[a,b]),a)
 assert.equal(resolveWindow('NOTEPAD.exe',[a]),a)
 const c={...a,title:'［Ｒ＆Ｄ］   log.*'}
 assert.equal(resolveWindow('[R&D] log.*',[c]),c)
 assert.equal(resolveWindow('log.*',[c]),c)
 assert.equal(resolveWindow('edge',[{title:'knowledge',app:'example'}]),null)
})
test('ambiguous matches and invented process names do not select a window',()=>{
 assert.equal(resolveWindow('日报',[a,b]),null)
 assert.equal(resolveWindow(a.title,[a,{...a}]),null)
 assert.throws(()=>resolveIntent({app:'notepad',readOnly:false},'打开记事本',[a,b]))
 for(const app of ['cmd','../pwsh','constructor','__proto__','file:///x','existing'])
  assert.throws(()=>resolveIntent({app,readOnly:false,hint:a.title},'操作电脑',[a,b]))
})
test('direct launch only accepts fixed programs and no argument strings',()=>{
 for(const q of ['打开字符映射表','open word','请启动计算器','打开7-Zip','打开记事本','请打开Excel'])assert(directLaunch(q),q)
 for(const q of ['打开计算器 & calc','打开Excel C:\\file.xlsm','打开浏览器','运行cmd','如何打开记事本'])assert(!directLaunch(q))
 assert.equal(resolveIntent({app:'notepad',hint:'记事本',readOnly:true},'打开记事本',[]).launch.name,'记事本')
})
test('typed requests are routed while questions and coding requests stay in conversation',()=>{
 for(const q of ['打开计算器','请打开Word文档','把三地数据整理成表格，再生成一份工作简报','把 @test.csv 汇总成电子表格','操作电脑，查看窗口','Open character map','制作一份工作简报'])assert(intent(q),q)
 for(const q of ['请不要启动画图','如何打开计算器？','为什么要用 Excel','能否打开记事本？','写一个生成Excel的Python脚本','hello','打开 password manager'])assert(!intent(q),q)
})
const order={title:'销售简报',word:true,body:'合计 300。',sheet:{columns:['城市','销量'],rows:[['上海',128],['北京',96],['广州',75]],column:1,op:'sum'}}
const goal='上海128 北京96 广州75'
test('statistical narrative cannot conflict with Excel calculation',()=>{
 const checked=orderOf(order,goal)
 assert.doesNotMatch(checked.body,/300/)
 assert.match(checked.body,/上海.*128.*广州.*75/)
 verifyTotal(checked,'销量 · 合计 299')
 assert.throws(()=>verifyTotal(checked,'销量 · 合计 300'))
 assert.throws(()=>orderOf(order,'上海129 北京96 广州75'))
})
test('unknown worksheet operations and bad column types are rejected',()=>{
 for(const patch of [{op:'eval'},{column:-1},{column:0},{rows:[[1]]},{rows:[[1,NaN]]},{columns:['A','a']}]){
  assert.throws(()=>orderOf({...order,sheet:{...order.sheet,...patch}},goal))
 }
})
test('CSV is read explicitly, in project, and replaces any generated rows',t=>{
 const dir=mkdtempSync(join(tmpdir(),'csv-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 writeFileSync(join(dir,'test.csv'),'地区,总数\n"东区",10\n西区,15')
 const csv=csvInput('汇总 @test.csv',dir)
 const plan=orderOf(order,'汇总 @test.csv',csv)
 assert.equal(plan.sheet.rows.length,2)
 verifyTotal(plan,'总数 25')
 assert.throws(()=>csvInput('汇总 @password.csv',dir))
 assert.equal(csvInput('汇总 @../x.csv',dir),null)
})
test('strict JSON and model retry do not authorize arbitrary launches',async()=>{
 assert.throws(()=>parseChoice('{"kind":"execute","path":"cmd"}'))
 const t={question:'操作电脑 查看已有窗口',approval:'smart',count:0}
 await automatic({note:()=>{},driver:async()=>[],ask:async()=>({content:'{"kind":"windows","targets":[{"app":"cmd","readOnly":false}]}'})},t,{},false,new AbortController().signal)
 assert.equal(t.status,'failed')
})
test('window discovery uses user-named targets only, no title list sent to the model',async()=>{
 const t={question:'操作电脑，只读查看甲项目窗口',approval:'smart',count:0}
 const c={note:()=>{},driver:async()=>[a,b],ask:async(_,body)=>{
  assert(!JSON.stringify(body).includes(b.title))
  return {content:'{"kind":"windows","targets":[{"app":"existing","hint":"甲项目","readOnly":false}]}'}
 },run:async(t,slots)=>{assert.equal(slots[0].target,a);assert(slots[0].readOnly);t.status='answered'}}
 await automatic(c,t,{},false,new AbortController().signal)
 assert.equal(t.status,'answered',t.error)
})
test('a denied launch never reads a candidate window',async()=>{
 const t={question:'打开计算器',approval:'ask',count:0}
 await automatic({note:()=>{},driver:async a=>{assert.equal(a.op,'list');return []},permission:async()=>false},t,{},false,new AbortController().signal)
 assert.equal(t.status,'cancelled')
})
