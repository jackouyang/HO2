// Local Q4 implementation, reviewed for V0.3
function inspectStack(names, pkg) {
  var order = ['Node.js', 'Python', 'Rust', 'Go', '.NET', 'Java'];
  var stacks = [];
  var checks = [];
  var set = {};
  var files = Object.create(null);
  var i, n, s;

  if (!Array.isArray(names)) names = [];
  for (i = 0; i < names.length; i++) {
    if (typeof names[i] === 'string' && !/[\\/]/.test(names[i])) {
      files[names[i]] = true;
    }
  }

  function addStack(name) {
    if (!set[name]) { set[name] = true; stacks.push(name); }
  }
  function addCheck(cmd) {
    if (!set[cmd]) { set[cmd] = true; checks.push(cmd); }
  }

  var hasPkg = files['package.json'] === true;
  var hasLock = files['package-lock.json'] || files['pnpm-lock.yaml'] ||
                files['yarn.lock'] || (files['bun.lockb'] || files['bun.lock']);

  if (hasPkg || hasLock) {
    addStack('Node.js');
    var pm = null;
    if (typeof pkg === 'string' && pkg.length > 0) {
      try {
        var obj = JSON.parse(pkg);
        if (obj && typeof obj === 'object' && !Array.isArray(obj) &&
            typeof obj.packageManager === 'string') {
          var raw = obj.packageManager;
          var at = raw.lastIndexOf('@');
          if (at > 0) {
            var tool = raw.substring(0, at);
            if (tool === 'npm' || tool === 'pnpm' || tool === 'yarn' || tool === 'bun') {
              pm = tool;
            }
          }
        }
      } catch (e) { /* corrupted JSON */ }
    }
    if (!pm) {
      if (files['pnpm-lock.yaml']) pm = 'pnpm';
      else if (files['yarn.lock']) pm = 'yarn';
      else if ((files['bun.lockb'] || files['bun.lock'])) pm = 'bun';
      else if (files['package-lock.json']) pm = 'npm';
    }
    if (!pm) pm = 'npm';

    var scripts = {};
    if (typeof pkg === 'string' && pkg.length > 0) {
      try {
        var p = JSON.parse(pkg);
        if (p && typeof p === 'object' && !Array.isArray(p) &&
            p.scripts && typeof p.scripts === 'object' && !Array.isArray(p.scripts)) {
          var keys = ['test', 'build', 'lint'];
          for (i = 0; i < keys.length; i++) {
            if (Object.prototype.hasOwnProperty.call(p.scripts, keys[i])) {
              scripts[keys[i]] = true;
            }
          }
        }
      } catch (e) { /* corrupted */ }
    }

    if (scripts.test) {
      addCheck(pm === 'npm' ? 'npm test' : pm + ' run test');
    }
    if (scripts.build) {
      addCheck(pm + ' run build');
    }
    if (scripts.lint) {
      addCheck(pm + ' run lint');
    }
  }

  if (files['pyproject.toml'] || files['pytest.ini'] || files['requirements.txt']) {
    addStack('Python');
    addCheck('python -m pytest');
  }
  if (files['Cargo.toml']) {
    addStack('Rust');
    addCheck('cargo test');
  }
  if (files['go.mod']) {
    addStack('Go');
    addCheck('go test ./...');
  }
  if (files['pom.xml']) {
    addStack('Java');
    addCheck('mvn test');
  }

  var dotnet = false;
  for (n in files) {
    if (!Object.prototype.hasOwnProperty.call(files, n)) continue;
    s = n.toLowerCase();
    var len = s.length;
    if (len > 4 && s.substring(len - 4) === '.sln') { dotnet = true; break; }
    if (len > 7 && s.substring(len - 7) === '.csproj') { dotnet = true; break; }
  }
  if (dotnet) {
    addStack('.NET');
    addCheck('dotnet test');
  }

  stacks.sort(function (a, b) {
    return order.indexOf(a) - order.indexOf(b);
  });

  return { stacks: stacks, checks: checks };
}
export {inspectStack}
