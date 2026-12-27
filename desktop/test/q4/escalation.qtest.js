test("npm test triggers build", () => {
  equal(engineeringIntent("运行 npm test"), "build");
});
test("powershell build triggers build", () => {
  equal(engineeringIntent("请用 PowerShell 构建整个项目"), "build");
});
test("cargo test triggers build", () => {
  equal(engineeringIntent("执行 cargo test"), "build");
});
test("install dependencies triggers build", () => {
  equal(engineeringIntent("安装依赖 npm install"), "build");
});
test("background service triggers jobs", () => {
  equal(engineeringIntent("开启后台任务运行服务"), "jobs");
});
test("subagent review triggers team", () => {
  equal(engineeringIntent("use subagents to review the code"), "team");
});
test("parallel development triggers team", () => {
  equal(engineeringIntent("并行开发多个模块"), "team");
});
test("invoke skill triggers skills", () => {
  equal(engineeringIntent("调用技能帮我处理"), "skills");
});
test("use mcp triggers skills", () => {
  equal(engineeringIntent("使用 MCP 工具"), "skills");
});
test("plan mode triggers plan", () => {
  equal(engineeringIntent("按计划模式开发"), "plan");
});
test("multi-stage plan triggers plan", () => {
  equal(engineeringIntent("制定多阶段开发计划"), "plan");
});
test("git branch triggers git", () => {
  equal(engineeringIntent("创建 git 分支并切换"), "git");
});
test("commit changes triggers git", () => {
  equal(engineeringIntent("提交改动到仓库"), "git");
});
test("运行项目测试 returns empty", () => {
  equal(engineeringIntent("运行项目测试"), "");
});
test("不要运行 pytest returns empty", () => {
  equal(engineeringIntent("不要运行 pytest"), "");
});
test("为什么 npm test 失败 returns empty", () => {
  equal(engineeringIntent("为什么 npm test 失败？"), "");
});
test("解释 git status returns empty", () => {
  equal(engineeringIntent("只解释 git status"), "");
});
test("修复并复测 returns empty", () => {
  equal(engineeringIntent("修复 money.js 并复测"), "");
});
test("hello returns empty", () => {
  equal(engineeringIntent("hello"), "");
});
test("normal chat returns empty", () => {
  equal(engineeringIntent("今天天气怎么样"), "");
});
test("host acceptance test", () => {
  try {
    var result = ["请执行 npm run build","请让子代理审查代码","后台运行服务","不要运行 pytest","为什么 npm test 失败？","只解释 git status","修复 money.js 并复测","运行项目测试","请用 PowerShell 编译项目"].map(engineeringIntent);
    equal(result, ["build","team","jobs","","","","","","build"]);
  } catch (e) {
    throw e;
  }
});
