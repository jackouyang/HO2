test("transcript json basic fields", () => {
  var result = transcript(
    [{ question: "hi", answer: "hello", mode: "chat", status: "done", start: 1000, model: "gpt-4", tps: 30 }],
    "My Chat",
    "json"
  );
  var parsed = JSON.parse(result);
  equal(parsed.title, "My Chat");
  equal(parsed.turns.length, 1);
  equal(parsed.turns[0].question, "hi");
  equal(parsed.turns[0].answer, "hello");
  equal(parsed.turns[0].mode, "chat");
  equal(parsed.turns[0].status, "done");
  equal(parsed.turns[0].start, 1000);
  equal(parsed.turns[0].model, "gpt-4");
  equal(parsed.turns[0].tps, 30);
});

test("transcript json whitelist excludes internal fields", () => {
  var result = transcript(
    [{ question: "q", answer: "a", mode: "m", status: "s", start: 1, internal: "secret", _id: 42 }],
    "T",
    "json"
  );
  var parsed = JSON.parse(result);
  equal(parsed.turns[0].internal, undefined);
  equal(parsed.turns[0]._id, undefined);
});

test("transcript json attachment only name and text", () => {
  var result = transcript(
    [{ question: "q", answer: "a", mode: "m", status: "s", start: 1, attachment: { name: "f.txt", text: "content", size: 99, path: "/x" } }],
    "T",
    "json"
  );
  var parsed = JSON.parse(result);
  equal(parsed.turns[0].attachment, { name: "f.txt", text: "content" });
});

test("transcript markdown includes title question answer and error", () => {
  var md = transcript(
    [{ question: "What is AI?", answer: "Artificial Intelligence", mode: "chat", status: "done", start: 1, error: "timeout" }],
    "AI Chat",
    "markdown"
  );
  equal(md.indexOf("# AI Chat") === 0, true);
  equal(md.indexOf("What is AI?") > -1, true);
  equal(md.indexOf("Artificial Intelligence") > -1, true);
  equal(md.indexOf("timeout") > -1, true);
});

test("transcript markdown attachment uses dynamic fence", () => {
  var md = transcript(
    [{ question: "q", answer: "a", mode: "m", status: "s", start: 1, attachment: { name: "code.py", text: "```\nprint('hi')\n```" } }],
    "T",
    "markdown"
  );
  equal(md.indexOf("code.py") > -1, true);
  equal(md.indexOf("````") > -1, true);
  equal(md.indexOf("print('hi')") > -1, true);
});

test("exportStem removes forbidden chars and trims", () => {
  equal(exportStem('file<>:"/\\|?*'), "file");
  equal(exportStem("hello...   "), "hello");
  equal(exportStem("a\\b:c*d?e\"f/g|h<i>j"), "abcdefghij");
});

test("exportStem handles reserved device names", () => {
  equal(exportStem("CON"), "CON_");
  equal(exportStem("nul.txt"), "nul_.txt");
  equal(exportStem("COM1"), "COM1_");
  equal(exportStem("LPT9"), "LPT9_");
  equal(exportStem("con.log"), "con_.log");
});

test("exportStem truncates to 90 chars and defaults", () => {
  var long = "a".repeat(100);
  equal(exportStem(long).length, 90);
  equal(exportStem(""), "对话");
  equal(exportStem("   "), "对话");
  equal(exportStem(null), "对话");
});

test("exportStem removes control characters", () => {
  equal(exportStem("he\x00llo\x1Fworld"), "helloworld");
  equal(exportStem("test\x7fname"), "testname");
});
