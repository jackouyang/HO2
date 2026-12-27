test("all steps pass returns passed", () => {
  equal(qualityGate([{ label: "build", exit: 0 }, { label: "test", exit: 0 }], true), "passed");
});

test("non-array steps returns unchecked", () => {
  equal(qualityGate("not an array", true), "unchecked");
});

test("empty array returns unchecked", () => {
  equal(qualityGate([], true), "unchecked");
});

test("verified false returns unchecked", () => {
  equal(qualityGate([{ label: "a", exit: 0 }], false), "unchecked");
});

test("verified not true returns unchecked", () => {
  equal(qualityGate([{ label: "a", exit: 0 }], 1), "unchecked");
});

test("timeout step returns interrupted", () => {
  equal(qualityGate([{ label: "a", exit: 0 }, { label: "b", exit: 1, timeout: true }], true), "interrupted");
});

test("aborted step returns interrupted", () => {
  equal(qualityGate([{ label: "a", exit: 0 }, { label: "b", exit: 0, aborted: true }], true), "interrupted");
});

test("non-zero exit code returns failed", () => {
  equal(qualityGate([{ label: "a", exit: 1 }], true), "failed");
});

test("null exit code returns failed", () => {
  equal(qualityGate([{ label: "a", exit: null }], true), "failed");
});

test("undefined exit code returns failed", () => {
  equal(qualityGate([{ label: "a", exit: undefined }], true), "failed");
});

test("string exit code zero returns failed", () => {
  equal(qualityGate([{ label: "a", exit: "0" }], true), "failed");
});

test("null step in array returns failed", () => {
  equal(qualityGate([null], true), "failed");
});

test("undefined step in array returns failed", () => {
  equal(qualityGate([undefined], true), "failed");
});

test("interrupted takes priority over failed", () => {
  equal(qualityGate([{ label: "a", exit: 1 }, { label: "b", exit: 0, timeout: true }], true), "interrupted");
});

test("missing exit property returns failed", () => {
  equal(qualityGate([{ label: "a" }], true), "failed");
});

test("verified must be strictly true not truthy", () => {
  equal(qualityGate([{ label: "a", exit: 0 }], "yes"), "unchecked");
});
