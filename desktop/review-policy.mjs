// Q4 implementation and regression fix, with integration review.
export function requirements(question) {
  const q = String(question).toLowerCase();
  return {
    visual: /\b(?:visual|ui|gui|hud|styling|screenshot|layout|canvas|css|website|frontend|game)\b|fps\s*(?:game|射击)|界面|视觉|布局|截图|网页|页面|网站|配色|渲染|游戏|画面|前端|美化|样式/.test(q),
    audio: /\b(?:audio|playback|sound|volume)\b|声音|音效|音量|音频|音响|重低音|枪击声|爆炸声/.test(q),
    performance: /\b(?:performance|latency|speed|perf|frame\s*(?:rate|time))\b|\d+\s*fps\b|性能|帧率|延迟|速度|耗时/.test(q),
  };
}

export function failureKey(steps) {
  if (!Array.isArray(steps)) return '';
  for (const step of steps) {
    if (!step || typeof step !== 'object') continue;
    if (step.exit === 0 && !step.timeout && !step.aborted) continue;
    const label = String(step.label ?? '');
    let sig = '';
    if (step.output) {
      const lines = String(step.output)
        .replace(/\x1b\[[0-9;]*m/g, '')
        .replace(/\b\d+(\.\d+)?\s*ms\b/g, '')
        .replace(/\b\d{4}-\d{2}-\d{2}[T ]\S+/g, '')
        .split('\n')
        .map(l => l.trim())
        .filter(Boolean);
      const pick =
        lines.find(l => /not ok/.test(l)) ||
        lines.find(l => /✖/.test(l) && !/failing tests/.test(l)) ||
        lines.find(l => /Error:/.test(l)) ||
        lines.find(l => /FAIL/.test(l)) ||
        lines.find(l => l.length > 0) ||
        '';
      sig = pick.replace(/:\d+:\d+\b|\(\s*\)/g, '').trim();
    }
    if (!sig) {
      sig = step.timeout ? 'timeout' : step.aborted ? 'aborted' : `exit:${step.exit}`;
    }
    return (label + ':' + sig).slice(0, 180);
  }
  return '';
}

export function verdict(quality, needs, reviews) {
  if (quality === 'failed' || quality === 'interrupted') return 'blocked';
  const keys = ['visual', 'audio', 'performance'];
  for (const k of keys) {
    if (needs?.[k] && reviews?.[k] === 'fail') return 'blocked';
  }
  if (quality === 'passed') {
    for (const k of keys) {
      if (needs?.[k] && reviews?.[k] !== 'pass') return 'pending';
    }
    return 'accepted';
  }
  return 'pending';
}
