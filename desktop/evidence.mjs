// Q4 implementation, marker scope and cancellation semantics reviewed for V0.5.

export function metricFailures(steps, limits = {}) {
  const failures = [];
  const requiredMetrics = new Set(Object.keys(limits));
  const globalSeen = new Set();
  let foundAnyMarker = false;

  for (const step of steps) {
    const { label, output } = step;
    const lines = typeof output === 'string' ? output.split('\n') : [];

    for (const line of lines) {
      const trimmed = line.trim().replace(/^#\s*/, '');
      if (!trimmed.startsWith('QSET_RESULT')) continue;
      foundAnyMarker = true;

      const rest = trimmed.slice('QSET_RESULT'.length).trim();

      let parsed;
      try {
        parsed = JSON.parse(rest);
      } catch {
        failures.push(`${label}: QSET_RESULT JSON parse failed`);
        continue;
      }

      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        failures.push(`${label}: QSET_RESULT not a valid object`);
        continue;
      }

      const keys = Object.keys(parsed);
      const colonCount = (rest.match(/:/g) || []).length;
      if (colonCount !== keys.length) {
        failures.push(`${label}: duplicate keys in QSET_RESULT`);
        continue;
      }

      if (/\\[u"'/]/.test(rest)) {
        failures.push(`${label}: escape sequences in QSET_RESULT`);
        continue;
      }

      for (const key of keys) {
        if (key==='constructor'||key==='prototype'||!/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(key)) {
          failures.push(`${label}: invalid metric name ${key}`);
          continue;
        }

        if (globalSeen.has(key)) {
          failures.push(`${label}: duplicate metric ${key}`);
          continue;
        }
        globalSeen.add(key);

        const value = parsed[key];
        if (typeof value !== 'number' || !Number.isFinite(value)) {
          failures.push(`${label}: metric ${key} not a finite number`);
          continue;
        }

        if (value < 0) {
          failures.push(`${label}: metric ${key} value ${value} below 0`);
        }

        if (Object.hasOwn(limits, key) && value > limits[key]) {
          failures.push(`${label}: metric ${key} value ${value} exceeds ${limits[key]}`);
        }
      }
    }

  }

  if(!foundAnyMarker && requiredMetrics.size) failures.push('missing QSET_RESULT marker');
  for (const req of requiredMetrics) {
    if (!globalSeen.has(req)) {
      failures.push(`missing required metric ${req}`);
    }
  }

  return failures;
}

export function classifyFailure({ reason, guarded, cancelled, attention } = {}) {
  if (cancelled) return 'stop';
  if (attention) return 'stop';
  if (typeof reason === 'string') {
    const r = reason.toLowerCase();
    if ((!guarded && r.includes('cancel')) || r.includes('signal') || r.includes('permission') || r.includes('refused')) {
      return 'stop';
    }
  }
  if (guarded) return 'repeat';
  if (typeof reason === 'string') {
    const r = reason.toLowerCase();
    if (r === 'timeout') return 'timeout';
    if (r === 'max_output_tokens') return 'output';
    if (r === 'context_length_exceeded') return 'context';
    if (r === 'completed') return 'done';
  }
  return 'unknown';
}

export function reconcile(previous, current) {
  const result = [];
  const prevKeys = new Set(Object.keys(previous));
  const currKeys = new Set(Object.keys(current));

  for (const key of currKeys) {
    if (!prevKeys.has(key) || previous[key] !== current[key]) {
      result.push(key);
    }
  }

  for (const key of prevKeys) {
    if (!currKeys.has(key)) {
      result.push(key);
    }
  }

  result.sort();
  return result;
}