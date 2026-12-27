// Derived from local Q4's second pass. Labels can escalate a decision but
// a harmless-looking label alone never grants access to a new window.
export const modes={ask:'逐步确认',smart:'智能确认',auto:'窗口内自主'}
const fold=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\p{Cf}\s&]+/gu,'')
export function risk(kind,label,app){
 const s=fold(label)
 if(kind==='point'||kind==='enter'||/terminal|cmd|pwsh|powershell|bash|shell|终端|控制台|console|regedit|mmc|wscript|script|taskmgr|conhost|code|devenv|wt$/.test(fold(app)))return true
 if(/删除|delete|移除|remove|销毁|destroy|丢弃|discard|清空|wipe|erase|清除|purge|drop|truncate|抹除|reset|重置|格式化|format|覆盖|overwrite|replace|替换|trash|回收站/.test(s))return true
 if(/发送|send|发布|publish|提交|submit|群发|broadcast|推送|push|分享|共享|share|上传|upload|投递|post|转发|转寄|回复|reply|评论|comment|邮件|mail|同步|sync|保存|save|导出|export|打印|print|下载|download|commit/.test(s))return true
 if(/支付|pay|付款|转账|transfer|汇款|remit|充值|recharge|购买|buy|purchase|checkout|结算|下单|placeorder|^order$|退款|refund|消费|spend|订阅|subscribe|billing|付费|打赏|donate/.test(s))return true
 if(/权限|permission|授权|allow|允许|管理员|admin|sudo|root|提权|elevate|防火墙|firewall|安全|security|加密|encrypt|解密|decrypt|证书|certificate|trust|信任|同意|accept|agree|禁用|disable/.test(s))return true
 if(/执行|execute|运行|run|编译|compile|构建|build|部署|deploy|脚本|script|eval|shell|命令|command|安装|install|卸载|启动|launch|重启|restart|关机|shutdown/.test(s))return true
 return /密码|password|凭证|credential|密钥|apikey|token|secret|验证码|otp|账号|账户|account|登录|login|signin|登出|logout|认证|auth|关闭|close|退出|quit|exit|终止|kill|结束进程|结束任务|确定|确认|confirm|^ok$|^yes$|^是$|应用更改|apply/.test(s)
}

export function approval(mode,{plan,item,target,state,goal,states}){
 if(mode!=='smart'&&mode!=='auto')return '逐步确认'
 const {kind,text}=plan
 if(state.limited||!item.name||item.name.endsWith('…'))return '控件信息不完整'
 if(risk(kind,item.name,target.app)||risk(kind,target.title,target.app))return '此操作可能产生重要影响'
 if(kind==='up'||kind==='down'||kind==='expand'||kind==='collapse')return ''
 if(kind==='set'){
  if(item.value)return '将替换已有内容'
  if(!text||text.length>160||/[\r\n\t\u202a-\u202e\u2066-\u2069]|:\/\/|[<>|;&$]/i.test(text))return '需核对输入内容'
  const fromGoal=goal.includes(text)
  const fromWindow=states.some(s=>s.items.some(i=>i.value===text||i.name===text))
  if(!fromGoal&&!fromWindow)return '输入内容由模型生成'
  if(mode==='auto'||/^(领取码|订单编号|编号|工单号|ordercode|ordernumber|姓名|name|标题|title|备注|notes?|草稿|draft|主题|subject)$/.test(fold(item.name)))return ''
  return '核对输入目标'
 }
 const named=item.name.length>=2&&goal.includes(item.name)
 if(kind==='click'&&named&&/^(核对|校验|预览|检查|validate|preview|check)(领取码|编号|订单编号|格式|编码|ordercode|format|code)$/.test(fold(item.name)))return ''
 if(mode==='auto'&&['select','toggle','click'].includes(kind)&&named)return ''
 if(['select','click'].includes(kind)&&/^(上一页|下一页|详情|预览|previouspage|nextpage|preview|details)$/.test(fold(item.name)))return ''
 return '核对操作及其后果'
}
