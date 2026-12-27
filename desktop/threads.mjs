// Local Q4 draft · integrated and reviewed for Q-set Agent 0.2
function chain(rows, id) {
  const map = new Map();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r && typeof r.id !== 'undefined') map.set(r.id, r);
  }
  const path = [];
  const visited = new Set();
  let cur = map.get(id);
  while (cur && typeof cur.id !== 'undefined') {
    if (visited.has(cur.id)) break;
    visited.add(cur.id);
    path.push(cur);
    if (cur.replyTo === undefined || cur.replyTo === null) break;
    const parent = map.get(cur.replyTo);
    if (!parent || parent.project !== cur.project) break;
    cur = parent;
  }
  path.reverse();
  return path;
}

function threads(rows, meta, search, trash) {
  const map = new Map();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r && typeof r.id !== 'undefined') map.set(r.id, r);
  }

  const rootCache = new Map();

  function findRoot(id) {
    if (rootCache.has(id)) return rootCache.get(id);
    const path = [];
    const visited = new Set();
    let cur = map.get(id);
    while (cur && typeof cur.id !== 'undefined') {
      if (visited.has(cur.id)) break;
      visited.add(cur.id);
      path.push(cur);
      if (cur.replyTo === undefined || cur.replyTo === null) break;
      const parent = map.get(cur.replyTo);
      if (!parent || parent.project !== cur.project) break;
      cur = parent;
    }
    const rootId = path.length > 0 ? path[path.length - 1].id : id;
    for (let i = 0; i < path.length; i++) {
      rootCache.set(path[i].id, rootId);
    }
    rootCache.set(id, rootId);
    return rootId;
  }

  const groups = new Map();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r || typeof r.id === 'undefined') continue;
    const rootId = findRoot(r.id);
    let arr = groups.get(rootId);
    if (!arr) {
      arr = [];
      groups.set(rootId, arr);
    }
    arr.push(r);
  }

  const lowerSearch = (search || '').toLowerCase();
  const result = [];

  for (const [rootId, msgs] of groups) {
    const safeMeta = Object.prototype.hasOwnProperty.call(meta || {}, rootId)
      ? (meta || {})[rootId] : {};
    const isTrashed = !!safeMeta.trashed;
    if (isTrashed !== !!trash) continue;

    let latest = msgs[0];
    for (let i = 1; i < msgs.length; i++) {
      if (msgs[i].start > latest.start) latest = msgs[i];
    }

    const rootMsg = msgs.find(m => m.id === rootId) || msgs[0];

    if (lowerSearch) {
      let match = false;
      const title = safeMeta.title || '';
      if (title.toLowerCase().includes(lowerSearch)) match = true;
      if (!match) {
        for (let i = 0; i < msgs.length; i++) {
          const m = msgs[i];
          if (m.question && m.question.toLowerCase().includes(lowerSearch)) { match = true; break; }
          if (m.answer && m.answer.toLowerCase().includes(lowerSearch)) { match = true; break; }
          if (m.attachment && m.attachment.name && m.attachment.name.toLowerCase().includes(lowerSearch)) { match = true; break; }
        }
      }
      if (!match) continue;
    }

    const title = safeMeta.title || (rootMsg.question ? rootMsg.question.substring(0, 60) : '');
    result.push({
      root: rootId,
      id: latest.id,
      title: title,
      pinned: !!safeMeta.pinned,
      status: latest.status,
      ...(latest.harness?{decision:latest.harness.decision}:{}),
      start: latest.start,
      count: msgs.length
    });
  }

  result.sort((a, b) => {
    if (a.pinned !== b.pinned) return b.pinned ? 1 : -1;
    return b.start - a.start;
  });

  return result;
}
export {chain,threads}
