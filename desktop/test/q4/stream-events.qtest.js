test("single data line with content", () => {
  const s = newStream();
  const r1 = s.push('data: {"choices":[{"delta":{"content":"Hi"}}]}\n\n');
  const r2 = s.push('data: [DONE]\n\n');
  equal(r1, [{ type: "text", text: "Hi" }]);
  equal(r2, [{ type: "done" }]);
});

test("multiple chunks split mid-line", () => {
  const s = newStream();
  const r1 = s.push('data: {"choices":[{"delta":{"content":"A"}}');
  const r2 = s.push(']}\n\ndata: [DONE]\n\n');
  equal(r1, []);
  equal(r2, [{ type: "text", text: "A" }, { type: "done" }]);
});

test("CRLF line endings", () => {
  const s = newStream();
  const r1 = s.push('data: {"choices":[{"delta":{"content":"B"}}]}\r\n\r\n');
  const r2 = s.push('data: [DONE]\r\n\r\n');
  equal(r1, [{ type: "text", text: "B" }]);
  equal(r2, [{ type: "done" }]);
});

test("comment lines are ignored", () => {
  const s = newStream();
  const r1 = s.push(':heartbeat\ndata: {"choices":[{"delta":{"content":"C"}}]}\n\n');
  const r2 = s.push('data: [DONE]\n\n');
  equal(r1, [{ type: "text", text: "C" }]);
  equal(r2, [{ type: "done" }]);
});

test("usage and speed events", () => {
  const s = newStream();
  const r1 = s.push('data: {"choices":[{"delta":{"content":"D"}}],"timings":{"predicted_per_second":42.5},"usage":{"prompt_tokens":10,"completion_tokens":5}}\n\n');
  const r2 = s.push('data: [DONE]\n\n');
  equal(r1, [
    { type: "text", text: "D" },
    { type: "usage", usage: { prompt_tokens: 10, completion_tokens: 5 } },
    { type: "speed", tps: 42.5 }
  ]);
  equal(r2, [{ type: "done" }]);
});

test("error field throws", () => {
  const s = newStream();
  let threw = false;
  try {
    s.push('data: {"error":{"message":"rate limit"}}\n\n');
  } catch (e) {
    threw = true;
  }
  equal(threw, true);
});

test("invalid JSON throws", () => {
  const s = newStream();
  let threw = false;
  try {
    s.push('data: not-json\n\n');
  } catch (e) {
    threw = true;
  }
  equal(threw, true);
});

test("final without DONE throws", () => {
  const s = newStream();
  let threw = false;
  try {
    s.push('data: {"choices":[{"delta":{"content":"x"}}]}\n\n', true);
  } catch (e) {
    threw = true;
  }
  equal(threw, true);
});

test("final flushes incomplete line with DONE", () => {
  const s = newStream();
  const r1 = s.push('data: {"choices":[{"delta":{"content":"tail"}}]}\n\ndata: [DONE]', true);
  equal(r1, [{ type: "text", text: "tail" }, { type: "done" }]);
});

test("done then ignore all input", () => {
  const s = newStream();
  s.push('data: [DONE]\n\n');
  const r = s.push('data: {"choices":[{"delta":{"content":"ignored"}}]}\n\n');
  equal(r, []);
});

test("empty content not emitted", () => {
  const s = newStream();
  const r1 = s.push('data: {"choices":[{"delta":{"content":""}}]}\n\n');
  const r2 = s.push('data: [DONE]\n\n');
  equal(r1, []);
  equal(r2, [{ type: "done" }]);
});

test("no choices field produces no events", () => {
  const s = newStream();
  const r1 = s.push('data: {"id":"123"}\n\n');
  const r2 = s.push('data: [DONE]\n\n');
  equal(r1, []);
  equal(r2, [{ type: "done" }]);
});
