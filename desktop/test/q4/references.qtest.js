test("scanLines basic match", () => {
  const files = [{ key: "a.txt", text: "hello world\nfoo bar" }];
  equal(scanLines(files, "hello"), [{ key: "a.txt", line: 1, text: "hello world" }]);
});

test("scanLines case insensitive", () => {
  const files = [{ key: "b.txt", text: "Hello World\nFOO" }];
  equal(scanLines(files, "hello"), [{ key: "b.txt", line: 1, text: "Hello World" }]);
});

test("scanLines CRLF and CR", () => {
  const files = [{ key: "c.txt", text: "line1\r\nline2\rline3" }];
  const res = scanLines(files, "line");
  equal(res.length, 3);
  equal(res[0].line, 1);
  equal(res[1].line, 2);
  equal(res[2].line, 3);
});

test("scanLines limit and invalid limit", () => {
  const files = [{ key: "d.txt", text: "a\na\na\na" }];
  equal(scanLines(files, "a", 2).length, 2);
  equal(scanLines(files, "a", 0).length, 0);
  equal(scanLines(files, "a", -1).length, 0);
  equal(scanLines(files, "a", 1.5).length, 0);
});

test("scanLines empty query returns empty", () => {
  const files = [{ key: "f.txt", text: "hello" }];
  equal(scanLines(files, "   "), []);
  equal(scanLines(files, ""), []);
});

test("scanLines long line truncation", () => {
  const longLine = "x".repeat(120) + "TARGET" + "y".repeat(120);
  const files = [{ key: "e.txt", text: longLine }];
  const res = scanLines(files, "target");
  equal(res.length, 1);
  equal(res[0].text.length <= 240, true);
  equal(res[0].text.includes("TARGET"), true);
});

test("references basic @path", () => {
  const names = ["src/app.js", "lib/util.js"];
  equal(references("check @src/app.js please", names), ["src/app.js"]);
});

test("references quoted path with spaces", () => {
  const names = ["my file.txt", "other.js"];
  equal(references('open @"my file.txt" now', names), ["my file.txt"]);
});

test("references trailing dot removed", () => {
  const names = ["app.js"];
  equal(references("look at @app.js.", names), ["app.js"]);
});

test("references skip email and unknown", () => {
  const names = ["a.js"];
  equal(references("email user@example.com and @unknown.js", names), []);
});

test("references skip duplicates and path traversal", () => {
  const names = ["a.js"];
  equal(references("@a.js and @a.js", names), ["a.js"]);
  equal(references("@../etc/passwd", ["../etc/passwd"]), []);
});

test("references case insensitive returns original", () => {
  const names = ["Src/App.JS"];
  equal(references("check @src/app.js", names), ["Src/App.JS"]);
});

test("references chinese punctuation adjacent", () => {
  const names = ["main.js"];
  equal(references("请看@main.js，很好", names), ["main.js"]);
});

test("references skip email even if name exists", () => {
  const names = ["foo.js"];
  equal(references("email a@foo.js here", names), []);
});

test("references handles english comma", () => {
  const names = ["bar.js"];
  equal(references("check @bar.js, ok", names), ["bar.js"]);
});

test("references chinese char before @ is ok", () => {
  const names = ["test.js"];
  equal(references("文件@test.js好了", names), ["test.js"]);
});
