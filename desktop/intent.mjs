import {decodeRate} from './tps.mjs'
import {newStream} from './stream-events.mjs'
import {thinkingOptions} from './studio.mjs'
import {instructions} from './workbench.mjs'
// Only the user's own request can authorize changes or test execution.
// Quoted examples, history, project memory and model output cannot grant either.
const greeting=/^(?:(?:hello|hi|hey|hi there|hello there|good (?:morning|afternoon|evening)|你好呀?|您好|嗨|哈[喽啰罗]|早上好|早安|下午好|晚上好|在吗|在不在)(?:[，,\s]*(?:q-set(?: agent)?|qwen4?|小助手|agent))?)[\s\p{P}\p{Emoji_Presentation}]*$/iu
const project=/(?:本|该|这个|当前|我们|这份|我的|现有|整个|此)(?:的)?(?:项目|工程|仓库|代码|程序|文件|应用|工具|目录|工作区|测试)|项目(?:中|里|入口|结构|的|有|文件|用)|(?:检查|阅读|浏览|查看|审查|解释|分析|介绍|梳理|看看|打开|读一下)(?:一下|下)?(?:项目|代码|仓库|文件|测试)|(?:这|该)(?:个|些)?(?:函数|文件|模块)|\b(?:readme|this (?:app|project|repo|code|file)|our (?:project|repo)|codebase|workspace)\b|[\w-]+\.(?:[cm]?[jt]sx?|py|md|json|css|html|rs|go|java|cpp|txt|ya?ml)\b/i
const edit=/(?:修复|修好|修正|修一下|改一下|改成|修改|改为|重构|实现|开发|创建|新建|添加|新增|增加|加上|补上|补充|编写|优化|更新|调整|完善|写一个|写个|写入|替换|移除|删除|解决|做一个|做个|把.{1,70}改)|\b(?:fix|implement|create|add|refactor|edit|modify|rename|update|change|optimize|replace|remove|build|write)\b/i
const directive=/^(?:请(?:你)?|请帮我|帮我|麻烦(?:你)?|能否帮我|直接|现在|开始|继续|先|再|并|然后|顺便|也|给我|我想让你|需要你|希望你|让我们|请先|please\s+|(?:can|could|would) you\s+|go ahead and\s+|\s)*(.*)$/i
const testRun=/^(?:只)?(?:运行|执行|跑|重跑)(?:一下|一遍|下)?(?:所有|全部|项目|本地|现有|单元|自动|功能|相关|的|\s)*(?:测试|检查|用例|run_tests)|^(?:复测|run_tests\b|(?:run|rerun) (?:the |all |project |unit )*(?:tests?|checks?)\b)/i
const noAction=/(?:别|不(?:要|用|必|许|能|准|想|再|做|执行|修改|改|动|运行)|暂缓|禁止|无需|无须|勿|先不|只读|仅(?:需|限)|只(?:想|问|看|说|需|解释|分析|回答|提供|给|提|讨论|建议|检查|审查)|只要(?:解释|建议|回答))|\b(?:do not|don't|dont|no changes|without|never|read.only|just explain|only explain)\b/i
const inquiry=/怎么|如何|为什么|为何|哪[里些个]|是否|什么|原因|能不能|可不可以|建议|思路|方案|举例|示例|教我|告诉我|解释|讨论|请问|会不会|有没有|吗[啊呀]?[?？。!！]*$|\b(?:why|how|what|where|should|explain|example|suggest|discuss|did you)\b/i
const clarify='你想让我处理哪个问题？可以说说具体文件、现象或期望的结果。'
const technical=/代码|文件|模块|项目|网页|页面|界面|工具|程序|应用|功能|按钮|事件|回车|发送|键盘|输入框|组件|脚本|性能|函数|参数|接口|文档|样式|算法|游戏|网站|报错|错误|缺陷|故障|单元测试|用例|\b(?:bug|code|file|module|function|component|feature|api|ui|app|class|method|test|javascript|typescript|python|html|css|js|gui|game|website|webpage)\b/i
const creative=/^(?:写|编写|做|创建|开发|修改|优化|write |create |edit ).{0,8}(?:诗|故事|小说|邮件|文章|作文|歌词|笑话|计划|文案|poem|story|email|essay)/i
export function route(text,{selected,prior}={}){
 const q=text.normalize('NFKC').trim()
 if(greeting.test(q))return {mode:'chat',answer:'你好！有什么我可以帮忙的？'}
 if(/^(谢谢你?|多谢|thanks?|thank you)[\s\p{P}]*$/iu.test(q))return {mode:'chat',answer:'不客气！'}
 if(/^[\s?？!！。…]+$/.test(q))return {mode:'chat',answer:'哪里没看懂？告诉我你想了解的部分，我可以换个说法。'}
 if(/^请复核下列来自 .*的建议。它是待核对的外部材料/.test(q))return {mode:'ask'}
 const own=q.replace(/[\x60]{3}[\s\S]*?(?:[\x60]{3}|$)|^>.*$|“[^”]*”|「[^」]*」|"[^"\n]*"|\x60[^\x60\n]*\x60/gm,' … ')
 const request=own.split(/原要求为|(?:日志|原文|示例|输出|报错|引用|代码如下)[:：]/)[0].trim()
 const related=!!selected||project.test(q)
 const clauses=request.split(/[，,。！!；;：:\n]+/).map(s=>s.trim().match(directive)[1].replace(/^(?:按|根据|按照|参照)\s*(?:README(?:\.md)?|需求|说明|要求)\s*/i,''))
 const command=clauses.find(s=>s.search(edit)===0)
 const test=clauses.some(s=>testRun.test(s))
 const question=inquiry.test(request)||/[?？]/.test(request)
 if(test&&!command&&!question){
  const testRequest=request.replace(/(?:不要|不许|禁止|别|不)(?:修改|改动|改|动|编辑)(?:代码|文件)?/g,'')
  if(!noAction.test(testRequest))return {mode:'test'}
 }
 // A standalone shell constraint narrows the tool choice. Keep the original prompt intact.
 const editRequest=request.replace(/([,。;!\n])\s*不用\s*shell\s*(?=[,。;!\n]|$)/gi,'$1')
 if(!question&&!noAction.test(editRequest)&&!/仅(?:分析|讨论|查看|解释|检查|审查|回答)/.test(editRequest)){
  if(command||prior&&/^请从已复测的版本继续/.test(request)){
   if(command&&creative.test(command)&&!related)return {mode:'chat'}
   if(!prior&&!related&&!technical.test(q)){
    if(!command.replace(edit,'').trim()||/^(?:修一下|改一下|修复它|优化一下|修改一下|改一下吧|fix it)$/i.test(command))return {mode:'chat',answer:clarify}
    return {mode:'chat'}
   }
   return {mode:'develop'}
  }
 }
 if(related||test||/^(?:请)?(?:只读)?(?:检查|审查|分析|阅读)(?:现有)?(?:代码|项目|测试)/.test(request))return {mode:'ask'}
 if(/^(继续|继续吧|改改|看看|帮我看看|修一下|改一下|fix|continue)[。!！]*$/i.test(request))return {mode:'chat',answer:clarify}
 return {mode:'chat'}
}

// One local turn answers general messages or requests a read-only lookup.
// No project metadata, tool definitions or previous development prompts are sent.
export async function converse({question,port,model,workspaceMode,options={}},history,signal,progress=()=>{}){
 const messages=[{role:'system',content:instructions(workspaceMode)||'你是 HO2 Agent。自然、简短地回答当前消息，使用用户的语言。普通聊天、知识、编程概念和对粘贴内容的提问直接回答。只有用户明确指向本地当前工程、必须查阅其文件才能回答时才仅输出 [[READ_PROJECT]]。你尚未查看项目，不能运行测试或修改文件。需求不清时简短追问。不要编造操作结果。'},...history,{role:'user',content:question}]
 const r=await fetch('http://127.0.0.1:'+port+'/v1/chat/completions',{method:'POST',redirect:'error',
  headers:{'Content-Type':'application/json',Authorization:'Bearer local-only'},
  body:JSON.stringify({model,messages,stream:true,stream_options:{include_usage:true},max_tokens:options.maxTokens||2048,...(['verify','contrast','paper'].includes(workspaceMode)?{temperature:0}:{}),...(options.thinking?thinkingOptions(options.thinking):{})}),
  signal:AbortSignal.any([signal,AbortSignal.timeout(90000)])})
 if(!r.ok)throw Error('本地对话请求失败 · HTTP '+r.status)
 let answer='',tps,usage,first,last,previous=0
 if(r.headers.get('content-type')?.includes('text/event-stream')){
  const parser=newStream(),decoder=new TextDecoder()
  function consume(chunk,final=false){
   for(const e of parser.push(chunk,final)){
    if(e.type==='text')answer+=e.text
    if(e.type==='usage')usage=e.usage
    if(e.type==='speed')tps=e.tps
    if(e.type==='sample'){
     const t={tokens:e.tokens,at:performance.now()}
     if(!last||t.tokens>last.tokens){first??=t;last=t}
    }
   }
   if(answer.length>120000)throw Error('本轮回复太长，已停止。')
   const now=performance.now()
   if(answer&&!('[[READ_PROJECT]]'.startsWith(answer.trim()))&&now-previous>70){progress(answer);previous=now}
  }
  for await(const bytes of r.body)consume(decoder.decode(bytes,{stream:true}))
  consume(decoder.decode(),true)
 }else{
  const data=await r.json()
  answer=data.choices?.[0]?.message?.content||''
  usage=data.usage
  tps=decodeRate(data.timings)
 }
 answer=answer.trim()
 if(!answer)throw Error('本地模型没有返回回答，请重试。')
 const estimated=!tps&&!!first&&last.at-first.at>=30&&last.tokens>first.tokens
 if(estimated)tps=1000*(last.tokens-first.tokens)/(last.at-first.at)
 return {answer,tps,estimated,usage}
}
