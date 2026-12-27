'use strict'
function isComputerGoal(raw){
 const q=String(raw).trim()
 if(/^\/computer\b/i.test(q))return true
 if(/^(?:请|帮我|请帮我)?(?:不要|不用|先别|别|do not|don't)|如何|怎么|为什么|能否|(?:什么|哪个)意思|[?？]\s*$/i.test(q))return false
 if(/^(?:请|帮我|请帮我)?(?:操作电脑|控制电脑|操作窗口|操作桌面|跨应用操作|帮我点击|在.{1,28}窗口(?:中|里)?(?:点击|输入|填写|查看|操作))|^(?:use my computer|control the window)\b/i.test(q))return true
 if(/(?:写|开发|生成|实现).{0,12}(?:代码|程序|脚本|插件|宏)|python|powershell|vba|[.]js\b|[.]py\b|如何使用/i.test(q))return false
 if(/^(?:请|帮我|请帮我)?(?:从|把|将).{1,36}(?:窗口|应用|收件箱).{0,50}(?:复制到|填入|填到|粘贴到|转录到)/.test(q))return true
 const app=/(?:Excel|(?<![a-z])Word(?![a-z])|\.xlsx\b|\.docx\b|记事本|计算器|画图|字符映射表|7[- ]?Zip|notepad|calculator|paint\b|character map|charmap|电子表格|工作簿|@[^ ]+\.csv)/i
 if(app.test(q)&&/(?:打开|启动|新建|写入|录入|计算|汇总|填写|点击|读取|整理|制作|生成|做一|创建|查看|用.{0,8}(?:Excel|Word)|\b(?:open|launch|create|write|use|make|start)\b)/i.test(q))return true
 return /(?:整理成|制成|汇总成|做一份|生成一份|制作|新建|生成|创建|做成).{0,10}(?:表格|电子表格|表格和简报|表格并.{0,5}简报|工作简报|销售简报|表格文件)/.test(q)
}
