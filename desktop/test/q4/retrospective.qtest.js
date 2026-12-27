test("empty array returns zeroed result", () => {
  equal(retrospect([]), { total: 0, failed: 0, recovered: 0, hotspots: [], advice: [] });
});

test("non-array input returns zeroed result", () => {
  equal(retrospect(null), { total: 0, failed: 0, recovered: 0, hotspots: [], advice: [] });
});

test("invalid rows are ignored", () => {
  equal(retrospect([null, 42, {}, { name: "", status: "completed" }, { name: "a", status: "unknown" }]), { total: 0, failed: 0, recovered: 0, hotspots: [], advice: [] });
});

test("failed then completed counts one recovery", () => {
  equal(retrospect([{ name: "pwsh", status: "failed" }, { name: "pwsh", status: "completed" }]), { total: 2, failed: 1, recovered: 1, hotspots: [{ name: "pwsh", failed: 1 }], advice: ["建议审查 pwsh 命令输出与退出码，减少脚本执行失败"] });
});

test("fail fail complete complete gives recovered 1", () => {
  equal(retrospect([{ name: "read", status: "failed" }, { name: "read", status: "failed" }, { name: "read", status: "completed" }, { name: "read", status: "completed" }]), { total: 4, failed: 2, recovered: 1, hotspots: [{ name: "read", failed: 2 }], advice: ["建议检查 read 目标路径与权限，避免文件读取失败"] });
});

test("fail complete fail complete gives recovered 2", () => {
  equal(retrospect([{ name: "edit", status: "failed" }, { name: "edit", status: "completed" }, { name: "edit", status: "failed" }, { name: "edit", status: "completed" }]), { total: 4, failed: 2, recovered: 2, hotspots: [{ name: "edit", failed: 2 }], advice: ["建议确认 edit 上下文匹配，减少编辑冲突与格式错误"] });
});

test("hotspots sorted by failed desc then first-fail order", () => {
  var rows = [
    { name: "grep", status: "failed" },
    { name: "pwsh", status: "failed" },
    { name: "grep", status: "failed" },
    { name: "pwsh", status: "failed" },
    { name: "read", status: "failed" }
  ];
  var res = retrospect(rows);
  equal(res.hotspots, [{ name: "grep", failed: 2 }, { name: "pwsh", failed: 2 }, { name: "read", failed: 1 }]);
});

test("hotspots capped at 3", () => {
  var rows = [
    { name: "a", status: "failed" },
    { name: "b", status: "failed" },
    { name: "c", status: "failed" },
    { name: "d", status: "failed" }
  ];
  equal(retrospect(rows).hotspots.length, 3);
});

test("invalid tool names rejected", () => {
  equal(retrospect([{ name: "tool with spaces", status: "failed" }, { name: "工具", status: "failed" }, { name: "", status: "failed" }]).total, 0);
});

test("no failures yields empty advice", () => {
  equal(retrospect([{ name: "pwsh", status: "completed" }]).advice, []);
});

test("advice max 3 items", () => {
  var rows = [
    { name: "pwsh", status: "failed" },
    { name: "read", status: "failed" },
    { name: "edit", status: "failed" },
    { name: "grep", status: "failed" },
    { name: "subagent", status: "failed" }
  ];
  equal(retrospect(rows).advice.length, 3);
});

test("valid names with underscores hyphens digits accepted", () => {
  equal(retrospect([{ name: "my-tool_v2", status: "failed" }]).total, 1);
});

test("trailing failures with no recovery count as zero recovered", () => {
  equal(retrospect([{ name: "x", status: "failed" }, { name: "x", status: "failed" }]).recovered, 0);
});
