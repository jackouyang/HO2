// Local Q4 implementation, reviewed for V0.3
function retrospect(rows) {
  if (!Array.isArray(rows)) return { total: 0, failed: 0, recovered: 0, hotspots: [], advice: [] };

  var NAME_RE = /^[a-zA-Z0-9_\-]{1,64}$/;
  var total = 0;
  var failedCount = 0;
  var recovered = 0;
  var failMap = new Map();
  var unrecovered = new Set();

  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (!r || typeof r !== 'object') continue;
    if (typeof r.name !== 'string' || !NAME_RE.test(r.name)) continue;
    if (r.status !== 'completed' && r.status !== 'failed') continue;
    total++;
    if (r.status === 'failed') {
      failedCount++;
      failMap.set(r.name, (failMap.get(r.name) || 0) + 1);
      unrecovered.add(r.name);
    } else {
      if (unrecovered.delete(r.name)) recovered++;
    }
  }

  var hotspots = [];
  failMap.forEach(function(count, name) {
    hotspots.push({ name: name, failed: count });
  });
  hotspots.sort((a,b)=>b.failed-a.failed);
  hotspots = hotspots.slice(0, 3);

  var advice = [];
  var adviceMap = {
    mcp__qset__verify: '先保存失败用例和退出码，修复后复跑同一组检查，核对测试入口未变',
    pwsh: '建议审查 pwsh 命令输出与退出码，减少脚本执行失败',
    read: '建议检查 read 目标路径与权限，避免文件读取失败',
    edit: '建议确认 edit 上下文匹配，减少编辑冲突与格式错误',
    grep: '建议优化 grep 正则与搜索范围，提高检索命中率',
    subagent: '建议拆分 subagent 任务粒度，避免子任务超时或资源不足'
  };
  for (var k = 0; k < hotspots.length && advice.length < 3; k++) {
    var tip = Object.hasOwn(adviceMap,hotspots[k].name) ? adviceMap[hotspots[k].name] : "检查失败步骤的前置条件并保留复现用例";
    if (tip) advice.push(tip);
  }

  return { total: total, failed: failedCount, recovered: recovered, hotspots: hotspots, advice: advice };
}
export {retrospect}
