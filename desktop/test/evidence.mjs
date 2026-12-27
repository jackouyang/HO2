// desktop/test/evidence.mjs
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { metricFailures, classifyFailure, reconcile } from '../evidence.mjs';

describe('metricFailures', () => {
  it('accepts valid QSET_RESULT with duplicateRows:0 and no failures', () => {
    const steps = [
      { label: 'step1', output: 'QSET_RESULT {"duplicateRows":0}' }
    ];
    const failures = metricFailures(steps);
    assert.deepEqual(failures, []);
  });

  it('accepts multiple metrics in one marker', () => {
    const steps = [
      { label: 'step1', output: 'QSET_RESULT {"duplicateRows":0,"totalRows":100}' }
    ];
    const failures = metricFailures(steps);
    assert.deepEqual(failures, []);
  });

  it('reports missing QSET_RESULT marker when required metrics exist', () => {
    const steps = [
      { label: 'step1', output: 'no marker here' }
    ];
    const failures = metricFailures(steps, { duplicateRows: 0 });
    assert.ok(failures.some(f => f.includes('missing QSET_RESULT marker')));
  });

  it('reports missing required metric not found in any step', () => {
    const steps = [
      { label: 'step1', output: 'QSET_RESULT {"totalRows":5}' }
    ];
    const failures = metricFailures(steps, { duplicateRows: 0 });
    assert.ok(failures.some(f => f.includes('missing required metric duplicateRows')));
  });

  it('reports metric exceeding limit', () => {
    const steps = [
      { label: 'step1', output: 'QSET_RESULT {"duplicateRows":5}' }
    ];
    const failures = metricFailures(steps, { duplicateRows: 0 });
    assert.ok(failures.some(f => f.includes('exceeds')));
  });

  it('reports wrong type (string value)', () => {
    const steps = [
      { label: 'step1', output: 'QSET_RESULT {"duplicateRows":"zero"}' }
    ];
    const failures = metricFailures(steps);
    assert.ok(failures.some(f => f.includes('not a finite number')));
  });

  it('reports wrong type (null value)', () => {
    const steps = [
      { label: 'step1', output: 'QSET_RESULT {"duplicateRows":null}' }
    ];
    const failures = metricFailures(steps);
    assert.ok(failures.some(f => f.includes('not a finite number')));
  });

  it('reports wrong type (boolean value)', () => {
    const steps = [
      { label: 'step1', output: 'QSET_RESULT {"duplicateRows":true}' }
    ];
    const failures = metricFailures(steps);
    assert.ok(failures.some(f => f.includes('not a finite number')));
  });

  it('reports malformed JSON', () => {
    const steps = [
      { label: 'step1', output: 'QSET_RESULT {not valid json' }
    ];
    const failures = metricFailures(steps);
    assert.ok(failures.some(f => f.includes('JSON parse failed')));
  });

  it('reports QSET_RESULT that is an array', () => {
    const steps = [
      { label: 'step1', output: 'QSET_RESULT [1,2,3]' }
    ];
    const failures = metricFailures(steps);
    assert.ok(failures.some(f => f.includes('not a valid object')));
  });

  it('reports QSET_RESULT that is a number', () => {
    const steps = [
      { label: 'step1', output: 'QSET_RESULT 42' }
    ];
    const failures = metricFailures(steps);
    assert.ok(failures.some(f => f.includes('not a valid object')));
  });

  it('reports same key twice in QSET_RESULT', () => {
    const steps = [
      { label: 'step1', output: 'QSET_RESULT {"duplicateRows":0,"duplicateRows":1}' }
    ];
    const failures = metricFailures(steps);
    assert.ok(failures.some(f => f.includes('duplicate keys')));
  });

  it('reports same metric name across multiple steps', () => {
    const steps = [
      { label: 'step1', output: 'QSET_RESULT {"duplicateRows":0}' },
      { label: 'step2', output: 'QSET_RESULT {"duplicateRows":1}' }
    ];
    const failures = metricFailures(steps);
    assert.ok(failures.some(f => f.includes('duplicate metric duplicateRows')));
  });

  it('rejects prototype-polluting key names (__proto__)', () => {
    const steps = [
      { label: 'step1', output: 'QSET_RESULT {"__proto__":1}' }
    ];
    const failures = metricFailures(steps);
    assert.ok(failures.some(f => f.includes('invalid metric name')));
  });

  it('rejects prototype-polluting key names (constructor)', () => {
    const steps = [
      { label: 'step1', output: 'QSET_RESULT {"constructor":1}' }
    ];


    const failures2 = metricFailures(steps);

    assert.match(failures2[0],/invalid metric name/);
  });

  it('rejects prototype-polluting key names (prototype)', () => {
    const steps = [
      { label: 'step1', output: 'QSET_RESULT {"prototype":1}' }
    ];
    const failures = metricFailures(steps);
    assert.match(failures[0],/invalid metric name/);
  });

  it('handles merge markers in output (conflict markers)', () => {
    const steps = [
      { label: 'step1', output: '<<<<<<< HEAD\nQSET_RESULT {"duplicateRows":0}\n=======\nQSET_RESULT {"duplicateRows":1}\n>>>>>>> branch' }
    ];
    const failures = metricFailures(steps);
    // Both markers are found; second one triggers duplicate metric
    assert.ok(failures.some(f => f.includes('duplicate metric duplicateRows')));
  });

  it('reports negative value', () => {
    const steps = [
      { label: 'step1', output: 'QSET_RESULT {"duplicateRows":-1}' }
    ];
    const failures = metricFailures(steps);
    assert.ok(failures.some(f => f.includes('below 0')));
  });

  it('reports Infinity as not finite', () => {
    const steps = [
      { label: 'step1', output: 'QSET_RESULT {"duplicateRows":1e999}' }
    ];
    const failures = metricFailures(steps);
    assert.ok(failures.some(f => f.includes('not a finite number')));
  });

  it('rejects NaN as invalid JSON', () => {
    const steps = [
      { label: 'step1', output: 'QSET_RESULT {"duplicateRows":NaN}' }
    ];
    const failures = metricFailures(steps);
    assert.ok(failures.some(f => f.includes('JSON parse failed')));
  });

  it('handles comment prefix with #', () => {
    const steps = [
      { label: 'step1', output: '# QSET_RESULT {"duplicateRows":0}' }
    ];
    const failures = metricFailures(steps);
    assert.deepEqual(failures, []);
  });

  it('reports invalid metric name starting with number', () => {
    const steps = [
      { label: 'step1', output: 'QSET_RESULT {"1bad":0}' }
    ];
    const failures = metricFailures(steps);
    assert.ok(failures.some(f => f.includes('invalid metric name')));
  });

  it('reports invalid metric name with special characters', () => {
    const steps = [
      { label: 'step1', output: 'QSET_RESULT {"bad-name":0}' }
    ];
    const failures = metricFailures(steps);
    assert.ok(failures.some(f => f.includes('invalid metric name')));
  });

  it('reports escape sequences in QSET_RESULT', () => {
    const steps = [
      { label: 'step1', output: 'QSET_RESULT {"key\\u0041":0}' }
    ];
    const failures = metricFailures(steps);
    assert.ok(failures.some(f => f.includes('escape sequences')));
  });

  it('handles multiple steps with mixed results', () => {
    const steps = [
      { label: 'step1', output: 'QSET_RESULT {"duplicateRows":0}' },
      { label: 'step2', output: 'no marker' }
    ];
    const failures = metricFailures(steps, { duplicateRows: 0 });

    assert.deepEqual(failures, []);
  });

  it('returns empty failures when no limits and valid marker present', () => {
    const steps = [
      { label: 'step1', output: 'QSET_RESULT {"foo":42}' }
    ];
    const failures = metricFailures(steps);
    assert.deepEqual(failures, []);
  });
});

describe('classifyFailure', () => {
  it('returns "stop" when cancelled is true', () => {
    assert.equal(classifyFailure({ cancelled: true }), 'stop');
  });

  it('returns "stop" when attention is true', () => {
    assert.equal(classifyFailure({ attention: true }), 'stop');
  });

  it('returns "stop" for reason containing "cancel"', () => {
    assert.equal(classifyFailure({ reason: 'user cancelled operation' }), 'stop');
  });

  it('returns "stop" for reason containing "signal"', () => {
    assert.equal(classifyFailure({ reason: 'received signal SIGTERM' }), 'stop');
  });

  it('returns "stop" for reason containing "permission"', () => {
    assert.equal(classifyFailure({ reason: 'permission denied' }), 'stop');
  });

  it('returns "stop" for reason containing "refused"', () => {
    assert.equal(classifyFailure({ reason: 'connection refused' }), 'stop');
  });

  it('returns "repeat" when guarded is true and no stop condition', () => {
    assert.equal(classifyFailure({ guarded: true }), 'repeat');
  });

  it('returns "timeout" for reason "timeout"', () => {
    assert.equal(classifyFailure({ reason: 'timeout' }), 'timeout');
  });

  it('returns "output" for reason "max_output_tokens"', () => {
    assert.equal(classifyFailure({ reason: 'max_output_tokens' }), 'output');
  });

  it('returns "context" for reason "context_length_exceeded"', () => {
    assert.equal(classifyFailure({ reason: 'context_length_exceeded' }), 'context');
  });

  it('returns "done" for reason "completed"', () => {
    assert.equal(classifyFailure({ reason: 'completed' }), 'done');
  });

  it('returns "unknown" for unrecognized reason', () => {
    assert.equal(classifyFailure({ reason: 'something_else' }), 'unknown');
  });

  it('returns "unknown" when no arguments provided', () => {
    assert.equal(classifyFailure(), 'unknown');
  });

  it('returns "unknown" for empty object', () => {
    assert.equal(classifyFailure({}), 'unknown');
  });

  it('cancelled takes priority over guarded', () => {
    assert.equal(classifyFailure({ cancelled: true, guarded: true }), 'stop');
  });

  it('attention takes priority over guarded', () => {
    assert.equal(classifyFailure({ attention: true, guarded: true }), 'stop');
  });

  it('guarded takes priority over timeout reason', () => {
    assert.equal(classifyFailure({ guarded: true, reason: 'timeout' }), 'repeat');
  });

  it('reason matching is case-insensitive for stop keywords', () => {
    assert.equal(classifyFailure({ reason: 'CANCELLED' }), 'stop');
  });

  it('reason matching for exact classifications is case-insensitive', () => {

    assert.equal(classifyFailure({ reason: 'Timeout' }), 'timeout');
  });
});

describe('reconcile', () => {
  it('returns empty array when objects are identical', () => {
    const obj = { a: 1, b: 2 };
    assert.deepEqual(reconcile(obj, obj), []);
  });

  it('returns empty array when both objects are empty', () => {
    assert.deepEqual(reconcile({}, {}), []);
  });

  it('detects added keys', () => {
    const prev = { a: 1 };
    const curr = { a: 1, b: 2 };
    assert.deepEqual(reconcile(prev, curr), ['b']);
  });

  it('detects removed keys', () => {
    const prev = { a: 1, b: 2 };
    const curr = { a: 1 };
    assert.deepEqual(reconcile(prev, curr), ['b']);
  });

  it('detects changed values', () => {
    const prev = { a: 1, b: 2 };
    const curr = { a: 1, b: 3 };
    assert.deepEqual(reconcile(prev, curr), ['b']);
  });

  it('detects multiple changes', () => {
    const prev = { a: 1, b: 2, c: 3 };
    const curr = { a: 10, b: 2, d: 4 };
    assert.deepEqual(reconcile(prev, curr), ['a', 'c', 'd']);
  });

  it('returns sorted keys', () => {
    const prev = { z: 1, a: 1, m: 1 };
    const curr = { z: 2, a: 2, m: 2 };
    const result = reconcile(prev, curr);
    assert.deepEqual(result, ['a', 'm', 'z']);
  });

  it('handles prev empty, curr has keys', () => {
    const prev = {};
    const curr = { x: 1, y: 2 };
    assert.deepEqual(reconcile(prev, curr), ['x', 'y']);
  });

  it('handles curr empty, prev has keys', () => {
    const prev = { x: 1, y: 2 };
    const curr = {};
    assert.deepEqual(reconcile(prev, curr), ['x', 'y']);
  });

  it('detects value changed from number to string', () => {
    const prev = { a: 1 };
    const curr = { a: '1' };
    assert.deepEqual(reconcile(prev, curr), ['a']);
  });

  it('detects value changed to null', () => {
    const prev = { a: 1 };
    const curr = { a: null };
    assert.deepEqual(reconcile(prev, curr), ['a']);
  });

  it('detects value changed to undefined', () => {
    const prev = { a: 1 };
    const curr = { a: undefined };
    assert.deepEqual(reconcile(prev, curr), ['a']);
  });

  it('handles object values with strict equality (reference check)', () => {
    const shared = { nested: true };
    const prev = { a: shared };
    const curr = { a: shared };
    assert.deepEqual(reconcile(prev, curr), []);
  });

  it('detects different object references as changed', () => {
    const prev = { a: { nested: true } };
    const curr = { a: { nested: true } };
    assert.deepEqual(reconcile(prev, curr), ['a']);
  });
});