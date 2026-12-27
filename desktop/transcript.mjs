// Local Q4 draft · integrated and reviewed for Q-set Agent 0.2
function transcript(turns, title, format) {
  if (format === 'json') {
    var safeTurns = turns.map(function(t) {
      var o = {};
      if (t.question !== undefined) o.question = t.question;
      if (t.answer !== undefined) o.answer = t.answer;
      if (t.mode !== undefined) o.mode = t.mode;
      if (t.status !== undefined) o.status = t.status;
      if (t.start !== undefined) o.start = t.start;
      if (t.model !== undefined) o.model = t.model;
      if (t.tps !== undefined) o.tps = t.tps;
      if (t.attachment) o.attachment = { name: t.attachment.name, text: t.attachment.text };
      if (t.estimated) o.estimated = true;
      if (t.error !== undefined) o.error = t.error;
      return o;
    });
    return JSON.stringify({ title: title, turns: safeTurns });
  }

  if (format === 'markdown') {
    var lines = ['# ' + title, ''];
    turns.forEach(function(t, i) {
      lines.push('## 第 ' + (i + 1) + ' 轮');
      lines.push('');
      lines.push('**提问**');
      lines.push('');
      lines.push(t.question);
      lines.push('');
      if (t.attachment) {
        lines.push('**附件 · ' + t.attachment.name + '**');
        lines.push('');
        const longest=Array.from(t.attachment.text.matchAll(/`+/g), m=>m[0].length).reduce((a,b)=>Math.max(a,b),2)
        const fence='`'.repeat(longest+1)
        lines.push(fence);
        lines.push(t.attachment.text);
        lines.push(fence);
        lines.push('');
      }
      lines.push('**回答**');
      lines.push('');
      lines.push(t.answer);
      lines.push('');
      if (t.error) {
        lines.push('**错误** ' + t.error);
        lines.push('');
      }
    });
    return lines.join('\n');
  }

  throw new Error('Invalid format: ' + format);
}

function exportStem(title) {
  if (!title || title.trim().length === 0) return '对话';

  var s = title;

  // Remove control characters (C0, C1, DEL)
  s = s.replace(/[\x00-\x1f\x7f-\x9f]/g, '');

  // Remove Windows forbidden characters
  s = s.replace(/[\\/:*?"<>|]/g, '');

  // Remove trailing spaces and dots
  s = s.replace(/[ .]+$/, '');

  // Remove leading spaces and dots (Windows hidden/system)
  s = s.replace(/^[ .]+/, '');

  if (s.length === 0) return '对话';

  // Truncate to 90 characters
  s = Array.from(s).slice(0,90).join("");

  // Remove trailing spaces/dots again after truncation
  s = s.replace(/[ .]+$/, '');

  if (s.length === 0) return '对话';

  // Check reserved device names (case-insensitive, with or without extension)
  var reserved = /^(CON|PRN|AUX|NUL|CLOCK\$|COM[0-9]|LPT[0-9])(\..+)?$/i;
  if (reserved.test(s)) {
    s = s.replace(/^([^.]+)/, '$1_');
  }

  return Array.from(s).slice(0,90).join('').replace(/[ .]+$/, '');
}
export {transcript,exportStem}
