// Local Q4 draft · integrated and reviewed for Q-set Agent 0.2
function scanLines(files, query, limit = 50) {
  if (!Array.isArray(files) || typeof query !== 'string') return [];
  const trimmed = query.trim();
  if (trimmed.length === 0) return [];
  if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 0) return [];
  const max = Math.min(limit, 100);
  if (max === 0) return [];
  const lowerQuery = trimmed.toLowerCase();
  const results = [];
  for (const file of files) {
    if (!file || typeof file.text !== 'string') continue;
    const lines = file.text.split(/\r\n|\r|\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const idx = line.toLowerCase().indexOf(lowerQuery);
      if (idx === -1) continue;
      if (results.length >= max) return results;
      let displayText = line;
      if (line.length > 240) {
        const half = Math.max(0, Math.floor((240-trimmed.length)/2));
        let start = Math.max(0, idx - half);
        let end = start + 240;
        if (end > line.length) {
          end = line.length;
          start = Math.max(0, end - 240);
        }
        displayText = line.slice(start, end);
      }
      results.push({ key: file.key, line: i + 1, text: displayText });
    }
  }
  return results;
}

function references(question, names) {
  if (typeof question !== 'string' || !Array.isArray(names)) return [];
  const nameMap = new Map();
  for (const n of names) {
    if (typeof n === 'string') nameMap.set(n.toLowerCase(), n);
  }
  const found = [];
  const seen = new Set();
  let i = 0;
  while (i < question.length) {
    if (question[i] !== '@') { i++; continue; }
    if (i > 0 && /[a-zA-Z0-9._%+\-]/.test(question[i - 1])) { i++; continue; }
    let j = i + 1;
    if (j >= question.length) break;
    let ref;
    if (question[j] === '"') {
      j++;
      const closeIdx = question.indexOf('"', j);
      if (closeIdx === -1) break;
      ref = question.slice(j, closeIdx);
      i = closeIdx + 1;
    } else {
      let end = j;
      while (end < question.length && !/[\s,;:!?()\u3000\u3001\u3002\uff0c\uff1b\uff1a\uff01\uff1f\uff08\uff09\u3010\u3011\u300a\u300b\u201c\u201d\u2018\u2019]/.test(question[end])) {
        end++;
      }
      ref = question.slice(j, end);
      i = end;
    }
    while (ref.endsWith('.')) ref = ref.slice(0, -1);
    if (ref.length === 0) continue;
    if(!nameMap.has(ref.toLowerCase())) {
      const candidates = names.filter(n=>ref.toLowerCase().startsWith(n.toLowerCase()) && /^\p{Script=Han}/u.test(ref.slice(n.length)))
      if(candidates.length)ref=candidates.sort((a,b)=>b.length-a.length)[0]
    }
    const lower = ref.toLowerCase();
    if (lower.includes('..')) continue;
    if (lower.includes('/') && lower.includes('://')) continue;
    if (!nameMap.has(lower)) continue;
    if (seen.has(lower)) continue;
    seen.add(lower);
    found.push(nameMap.get(lower));
  }
  return found;
}
export {scanLines,references}
