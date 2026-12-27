// Local Q4 draft · integrated and reviewed for Q-set Agent 0.2
function newStream() {
  let buf = '';
  let done = false;
  let dataLines = [];

  function processLine(line) {
    if(done)return [];
    if (line === '') {
      if (dataLines.length === 0) return [];
      const raw = dataLines.join('\n');
      dataLines = [];
      if (raw === '[DONE]') {
        done = true;
        return [{ type: 'done' }];
      }
      let obj;
      try { obj = JSON.parse(raw); } catch (e) { throw new Error('Invalid JSON'); }
      if (obj.error) throw new Error(obj.error.message || 'API error');
      const events = [];
      const choice = obj.choices && obj.choices[0];
      if (choice && choice.delta && typeof choice.delta.content === 'string' && choice.delta.content !== '') {
        events.push({ type: 'text', text: choice.delta.content });
      }
      if(Number.isSafeInteger(obj.x_completion_tokens)&&obj.x_completion_tokens>0)events.push({type:'sample',tokens:obj.x_completion_tokens})
      if (obj.usage) {
        events.push({ type: 'usage', usage: obj.usage });
      }
      if (obj.timings && Number.isFinite(obj.timings.predicted_per_second) && obj.timings.predicted_per_second > 0) {
        events.push({ type: 'speed', tps: obj.timings.predicted_per_second });
      }
      return events;
    }
    if (line.startsWith(':')) return [];
    if (line.startsWith('data:')) {
      let val = line.slice(5);
      if (val.startsWith(' ')) val = val.slice(1);
      dataLines.push(val);
    }
    return [];
  }

  return {
    push(chunk, final) {
      if (done) return [];
      buf += chunk;
      const events = [];
      let idx;
      while ((idx = buf.indexOf('\n')) !== -1) {
        let line = buf.slice(0, idx);
        if (line.endsWith('\r')) line = line.slice(0, -1);
        buf = buf.slice(idx + 1);
        const evts = processLine(line);
        for (let i = 0; i < evts.length; i++) events.push(evts[i]);
      }
      if (final) {
        if (buf.length > 0) {
          let line = buf;
          if (line.endsWith('\r')) line = line.slice(0, -1);
          buf = '';
          const evts = processLine(line);
          for (let i = 0; i < evts.length; i++) events.push(evts[i]);
        }
        if (dataLines.length > 0) {
          const evts = processLine('');
          for (let i = 0; i < evts.length; i++) events.push(evts[i]);
        }
        if (!done) throw new Error('Stream ended without [DONE]');
      }
      return events;
    }
  };
}
export {newStream}
