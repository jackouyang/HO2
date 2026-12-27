// 任务就绪条件。这里留了一个可复现的错误，请用工程工具定位。
module.exports = function board(tasks) {
  var taskMap = Object.create(null);
  var i, j, t, dep, allDone;

  for (i = 0; i < tasks.length; i++) {
    if (taskMap[tasks[i].id]) {
      throw new Error("Duplicate id: " + tasks[i].id);
    }
    taskMap[tasks[i].id] = tasks[i];
  }

  var ready = [];
  var blocked = [];
  var doneCount = 0;

  for (i = 0; i < tasks.length; i++) {
    t = tasks[i];

    if (t.done) {
      doneCount++;
      continue;
    }

    allDone = true;
    for (j = 0; j < t.depends.length; j++) {
      dep = taskMap[t.depends[j]];
      if (!dep || dep.done) {
        allDone = false;
        break;
      }
    }

    if (allDone) {
      ready.push(t.id);
    } else {
      blocked.push(t.id);
    }
  }

  return { ready: ready, blocked: blocked, done: doneCount };
}
