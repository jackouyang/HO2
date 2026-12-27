export function handoff(previous) {
  if (!previous || previous.mode !== 'engineering' || !previous.harness) return '';
  const h = previous.harness;
  const parts = [];
  const goal = typeof previous.question === 'string' ? previous.question.slice(0, 120) : '';
  if (goal) parts.push(`目标: ${goal}`);
  const verdict = h.decision || '';
  if (verdict) parts.push(`判定: ${verdict}`);
  const labels = Array.isArray(previous.verification)
    ? previous.verification.filter(v => v && v.exit !== 0).map(v => String(v.label || '').slice(0, 60))
    : [];
  if (labels.length) parts.push(`失败项: ${labels.slice(0, 5).join(', ')}`);
  const attempts = Array.isArray(h.attempts) && h.attempts.at(-1)?.key ? h.attempts : [];
  if (attempts.length) {
    const last = attempts[attempts.length - 1];
    parts.push(`最新失败: ${String(last.key).slice(0, 100)}`);
  }
  const needs = h.needs || {};
  const reviews = h.reviews || {};
  const notes = h.notes || {};
  const titleMap = { visual: '画面', audio: '声音', performance: '性能' };
  const unmet = [];
  for (const [k, title] of Object.entries(titleMap)) {
    if (needs[k] && reviews[k] !== 'pass') {
      const note = typeof notes[k] === 'string' ? notes[k].slice(0, 80) : '';
      unmet.push(note ? `${title}(${note})` : title);
    }
  }
  if (unmet.length) parts.push(`未达标: ${unmet.join(', ')}`);
  const files = Array.isArray(h.files) ? h.files.map(f => String(f).slice(0, 80)).slice(0, 8) : [];
  if (files.length) parts.push(`写入请求涉及: ${files.join(', ')}`);
  return Array.from(parts.join(' / ')).slice(0,620).join('');
}
