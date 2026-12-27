const {test} = require('node:test')
const {deepStrictEqual:equal} = require('node:assert')
const board = require('./board')

test("empty tasks returns empty result", () => {
  equal(board([]), { ready: [], blocked: [], done: 0 });
});

test("all done tasks counted correctly", () => {
  var tasks = [
    { id: "a", depends: [], done: true },
    { id: "b", depends: [], done: true }
  ];
  equal(board(tasks), { ready: [], blocked: [], done: 2 });
});

test("task with no dependencies is ready", () => {
  var tasks = [
    { id: "a", depends: [], done: false }
  ];
  equal(board(tasks), { ready: ["a"], blocked: [], done: 0 });
});

test("task blocked by incomplete dependency", () => {
  var tasks = [
    { id: "a", depends: [], done: false },
    { id: "b", depends: ["a"], done: false }
  ];
  equal(board(tasks), { ready: ["a"], blocked: ["b"], done: 0 });
});

test("task ready when all dependencies are done", () => {
  var tasks = [
    { id: "a", depends: [], done: true },
    { id: "b", depends: ["a"], done: false }
  ];
  equal(board(tasks), { ready: ["b"], blocked: [], done: 1 });
});

test("missing dependency treated as not done", () => {
  var tasks = [
    { id: "a", depends: ["x"], done: false }
  ];
  equal(board(tasks), { ready: [], blocked: ["a"], done: 0 });
});

test("duplicate id throws error", () => {
  var tasks = [
    { id: "a", depends: [], done: false },
    { id: "a", depends: [], done: false }
  ];
  var threw = false;
  try { board(tasks); } catch (e) { threw = true; }
  equal(threw, true);
});

test("preserves input order and does not mutate input", () => {
  var tasks = [
    { id: "c", depends: ["a"], done: false },
    { id: "a", depends: [], done: true },
    { id: "b", depends: [], done: false }
  ];
  var snapshot = JSON.parse(JSON.stringify(tasks));
  var result = board(tasks);
  equal(result.ready, ["c", "b"]);
  equal(result.blocked, []);
  equal(result.done, 1);
  equal(tasks, snapshot);
});

test("multiple ready and blocked tasks mixed", () => {
  var tasks = [
    { id: "x", depends: [], done: true },
    { id: "y", depends: ["x"], done: false },
    { id: "z", depends: ["y"], done: false },
    { id: "w", depends: [], done: false }
  ];
  equal(board(tasks), { ready: ["y", "w"], blocked: ["z"], done: 1 });
});

test("host scenario with plan and dev", () => {
  var tasks = [
    { id: "dev", depends: ["plan"], done: false },
    { id: "plan", depends: [], done: true }
  ];
  equal(board(tasks), { ready: ["dev"], blocked: [], done: 1 });
});
