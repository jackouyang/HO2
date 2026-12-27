test("empty inputs returns empty result", () => {
  equal(inspectStack([], ""), { stacks: [], checks: [] });
});

test("Node.js npm with all scripts", () => {
  var pkg = JSON.stringify({ scripts: { test: "jest", build: "tsc", lint: "eslint" } });
  var r = inspectStack(["package.json", "package-lock.json"], pkg);
  equal(r.stacks, ["Node.js"]);
  equal(r.checks, ["npm test", "npm run build", "npm run lint"]);
});

test("Node.js pnpm via packageManager field", () => {
  var pkg = JSON.stringify({ packageManager: "pnpm@8.6.0", scripts: { test: "vitest" } });
  var r = inspectStack(["package.json", "pnpm-lock.yaml"], pkg);
  equal(r.stacks, ["Node.js"]);
  equal(r.checks, ["pnpm run test"]);
});

test("Node.js yarn via lock file only", () => {
  var pkg = JSON.stringify({ scripts: { build: "webpack" } });
  var r = inspectStack(["package.json", "yarn.lock"], pkg);
  equal(r.stacks, ["Node.js"]);
  equal(r.checks, ["yarn run build"]);
});

test("Node.js bun via lock file", () => {
  var pkg = JSON.stringify({ scripts: { lint: "biome" } });
  var r = inspectStack(["package.json", "bun.lockb"], pkg);
  equal(r.stacks, ["Node.js"]);
  equal(r.checks, ["bun run lint"]);
});

test("corrupted package.json still detects Node.js with npm fallback", () => {
  var r = inspectStack(["package.json"], "{broken json!!!");
  equal(r.stacks, ["Node.js"]);
  equal(r.checks, []);
});

test("Python detection from requirements.txt", () => {
  var r = inspectStack(["requirements.txt"], "");
  equal(r.stacks, ["Python"]);
  equal(r.checks, ["python -m pytest"]);
});

test("Python detection from pyproject.toml", () => {
  var r = inspectStack(["pyproject.toml"], "");
  equal(r.stacks, ["Python"]);
  equal(r.checks, ["python -m pytest"]);
});

test("Python detection from pytest.ini", () => {
  var r = inspectStack(["pytest.ini"], "");
  equal(r.stacks, ["Python"]);
  equal(r.checks, ["python -m pytest"]);
});

test("Rust detection from Cargo.toml", () => {
  var r = inspectStack(["Cargo.toml"], "");
  equal(r.stacks, ["Rust"]);
  equal(r.checks, ["cargo test"]);
});

test("Go detection from go.mod", () => {
  var r = inspectStack(["go.mod"], "");
  equal(r.stacks, ["Go"]);
  equal(r.checks, ["go test ./..."]);
});

test(".NET detection from .sln file", () => {
  var r = inspectStack(["MyApp.sln"], "");
  equal(r.stacks, [".NET"]);
  equal(r.checks, ["dotnet test"]);
});

test(".NET detection from .csproj file", () => {
  var r = inspectStack(["MyApp.csproj"], "");
  equal(r.stacks, [".NET"]);
  equal(r.checks, ["dotnet test"]);
});

test("Java detection from pom.xml", () => {
  var r = inspectStack(["pom.xml"], "");
  equal(r.stacks, ["Java"]);
  equal(r.checks, ["mvn test"]);
});

test("ignores subdirectory entries", () => {
  var r = inspectStack(["src/main.py", "lib/go.mod"], "");
  equal(r.stacks, []);
  equal(r.checks, []);
});

test("ignores non-string entries in names", () => {
  var r = inspectStack([42, null, undefined, "Cargo.toml", {}], "");
  equal(r.stacks, ["Rust"]);
  equal(r.checks, ["cargo test"]);
});

test("stacks ordered as Node.js Python Rust Go .NET Java", () => {
  var pkg = JSON.stringify({ scripts: { test: "jest" } });
  var r = inspectStack(
    ["package.json", "requirements.txt", "Cargo.toml", "go.mod", "app.sln", "pom.xml"],
    pkg
  );
  equal(r.stacks, ["Node.js", "Python", "Rust", "Go", ".NET", "Java"]);
});

test("multiple Python files produce single check", () => {
  var r = inspectStack(["pyproject.toml", "requirements.txt", "pytest.ini"], "");
  equal(r.stacks, ["Python"]);
  equal(r.checks, ["python -m pytest"]);
});

test("packageManager with invalid tool name falls back to lock file", () => {
  var pkg = JSON.stringify({ packageManager: "unknown@1.0.0" });
  var r = inspectStack(["package.json", "yarn.lock"], pkg);
  equal(r.stacks, ["Node.js"]);
  equal(r.checks, []);
});

test("only existing script keys produce checks", () => {
  var pkg = JSON.stringify({ scripts: { build: "tsc" } });
  var r = inspectStack(["package.json"], pkg);
  equal(r.checks, ["npm run build"]);
});

test("prototype pollution keys are ignored", () => {
  var pkg = '{"scripts":{"__proto__":"bad","toString":"bad","test":"jest"}}';
  var r = inspectStack(["package.json"], pkg);
  equal(r.checks, ["npm test"]);
});

test("null and undefined inputs handled gracefully", () => {
  equal(inspectStack(null, null), { stacks: [], checks: [] });
  equal(inspectStack(undefined, undefined), { stacks: [], checks: [] });
});
