import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {existsSync} from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'
import {ensure} from './workspace.mjs'

// Local Q4 matcher, reviewed for ambiguity, CJK boundaries and literal punctuation.
export const norm=s=>typeof s==='string'?s.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' '):''
const withoutExe=s=>norm(s).replace(/\.exe$/,'')
export function matches(hint,rows){
 const h=norm(hint)
 if(h.length<2||h.length>256||!Array.isArray(rows))return []
 const valid=rows.filter(r=>norm(r?.title))
 const exact=valid.filter(r=>norm(r.title)===h)
 if(exact.length)return exact
 const literal=h.replace(/[.*+?^{}$()|[\]\\]/g,'\\$&')
 const re=new RegExp((/^[a-z0-9]/.test(h)?'(?<![a-z0-9])':'')+literal+(/[a-z0-9]$/.test(h)?'(?![a-z0-9])':''))
 return valid.filter(r=>withoutExe(r.app)===withoutExe(h)||re.test(norm(r.title)))
}
export function resolveWindow(hint,rows){
 const found=matches(hint,rows)
 return found.length===1?found[0]:null
}
const system=join(process.env.SystemRoot||'C:\\Windows','System32')
const office=join(process.env.ProgramFiles||'C:\\Program Files','Microsoft Office','root','Office16')
export const known={
 excel:{name:'Excel',exe:join(office,'EXCEL.EXE'),apps:['excel'],aliases:/excel/i},
 word:{name:'Word',exe:join(office,'WINWORD.EXE'),apps:['winword'],aliases:/word/i},
 notepad:{name:'记事本',exe:join(system,'notepad.exe'),apps:['notepad'],aliases:/记事本|notepad/i},
 calculator:{name:'计算器',exe:join(system,'calc.exe'),apps:['calculatorapp','calculator','calc'],aliases:/计算器|calculator|\bcalc\b/i},
 charmap:{name:'字符映射表',exe:join(system,'charmap.exe'),apps:['charmap'],aliases:/字符映射表|character map|charmap/i},
 paint:{name:'画图',exe:existsSync(join(system,'mspaint.exe'))?join(system,'mspaint.exe'):join(process.env.LOCALAPPDATA||system,'Microsoft/WindowsApps/mspaint.exe'),apps:['mspaint','paint'],aliases:/画图|mspaint|\bpaint\b/i},
 archive:{name:'7-Zip',exe:join(process.env.ProgramFiles||'C:\\Program Files','7-Zip','7zFM.exe'),apps:['7zfm'],aliases:/7[- ]?zip|7zfm/i}
}
const generic=/^(?:应用|软件|窗口|当前|电脑|操作|桌面|这个|打开|显示|程序|app|window|desktop|windows)$/i
export function resolveIntent(intent,goal,rows){
 const id=intent?.app
 ensure(typeof id==='string'&&(id==='existing'||Object.hasOwn(known,id)),'不支持启动此应用，请先打开并指明窗口名称')
 ensure(typeof intent.readOnly==='boolean','缺少窗口访问范围')
 const hint=norm(intent.hint)
 const specific=hint.length>=2&&norm(goal).includes(hint)&&!generic.test(hint)
 let found=[],launch=null
 if(id==='existing'){
  ensure(specific,'请在需求里提供目标应用名或窗口标题中的关键词')
  found=matches(hint,rows)
 }else{
  const app=known[id]
  const eligible=rows.filter(r=>app.apps.includes(withoutExe(r.app)))
  const detailed=specific&&!app.aliases.test(hint)
  found=detailed?matches(hint,eligible):eligible
  if((!found.length&&!detailed)||intent.fresh===true&&/新开|新建|新窗口|另开|\bnew\b/i.test(goal))launch=app
 }
 ensure(launch||found.length,'未找到对应窗口，请检查标题或还原窗口')
 if(!launch)ensure(found.length===1,'有多个符合条件的窗口。请在需求里加上具体标题，或使用手动选择。')
 const readOnly=intent.readOnly||/只读|只查看|仅读取|不要操作|不要修改|不要点击|read[- ]?only/i.test(goal)&&intent.sole
 return {target:launch?null:found[0],launch,readOnly:!!readOnly,implicit:id!=='existing'&&!known[id].aliases.test(goal)}
}
export async function openKnown(app,before,driver,signal){
 ensure(Object.values(known).includes(app)&&existsSync(app.exe),'本机未找到受支持的应用')
 signal.throwIfAborted()
 // Interactive application requested by the user. Never use a model-supplied command or arguments.
 const child=spawn(app.exe,[],{shell:false,windowsHide:false,detached:true,stdio:'ignore'})
 let failed=false
 child.on('error',()=>{failed=true})
 child.unref()
 for(let tries=0;tries<26;tries++){
  await wait(240,undefined,{signal})
  ensure(!failed,'应用启动失败')
  const candidates=(await driver({op:'list'},signal)).filter(w=>app.apps.includes(withoutExe(w.app))&&!before.some(p=>p.hwnd===w.hwnd))
  const own=candidates.find(w=>w.pid===child.pid)
  if(own)return own
  if(candidates.length===1&&tries>=2&&child.exitCode===0)return candidates[0]
 }
 throw Error('未看到独立的新窗口，已停止。不会改动原有窗口。')
}
