// Local Q4 implementation, reviewed for V0.3
function engineeringIntent(question) {
  if(typeof question!=='string')return ''
  const q=question.toLowerCase().replace(/\x60{3}[\s\S]*?\x60{3}|^>.*$|“[^”]*”|"[^"]*"/gm,' ').split(/(?:日志|示例|引用|输出|报错)[：:]/)[0].trim()
  const first=q.split(/[，,。！!；;\n]/)[0]
  if(!/[?？]|解释|如何|怎么|为什么/.test(q)&&/^(?:请)?(?:先)?(?:调用|用|使用|运行)\s*mcp__qset__verify\b/.test(first))return 'skills'
  if(!/[?？]|解释|如何|怎么|为什么/.test(q)&&/^(?:请)?(?:先)?(?:让|用|调用|委派|启动)\s*(?:一个|多个|两个)?\s*(?:subagent|子代理)/.test(first))return 'team'
  if(!q||/不许|无需|先不|禁止|不要|不要执行|别|解释|如何|为什么|能否|怎么|[？?]|^(?:what|how|why|explain|do not|don't)\b/.test(q))return ''
  if(/并行开发|请.{0,5}子代理|用.{0,4}子代理|\buse subagents?\b/.test(q))return 'team'
  if(/(编译|构建|打包)(项目|工程|应用|整个|仓库)|安装依赖|(?:执行|运行|跑|run|execute).*(?:go test|dotnet|python|pwsh|npm|pytest|cargo|mvn|gradle|cmake)/.test(q))return 'build'
  if (/运行项目测试/.test(q)) return "";
  if (/(不要|别|禁止|为什么|解释|修复|复测)/.test(q)) return "";
  if (/(创建|新建|切换|合并|提交|checkout|commit|merge|branch|push|pull request)/.test(q) && /(git|分支|branch|commit|提交|改动|变更|pr\b)/.test(q)) return "git";
  if (/(计划|规划|阶段|分步|roadmap|plan mode)/.test(q) && /(开发|模式|设计|阶段|plan|多步|方案)/.test(q)) return "plan";
  if (/(调用|使用|运行|执行|invoke|use|run)/.test(q) && /(技能|skill|mcp|workflow|工作流)/.test(q)) return "skills";
  if (/(子代理|子agent|subagent|sub.?agent|并行开发|并行处理|parallel agents)/.test(q)) return "team";
  if (/(后台|background|daemon|服务|service)/.test(q) && /(开启|启动|运行|start|run|spawn|launch)/.test(q)) return "jobs";
  if (/(运行|执行|跑|编译|构建|安装|部署|run|execute|build|compile|install|deploy)/.test(q) && /(npm|npx|yarn|pnpm|pip|cargo|mvn|gradle|make|cmake|powershell|cmd|shell|终端|terminal|pytest|jest|mocha|vitest|webpack|vite|tsc|gcc|g\+\+)/.test(q)) return "build";
  return "";
}
export {engineeringIntent}
