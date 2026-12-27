import test from 'node:test';
import assert from 'node:assert/strict';
import { requirements, failureKey, verdict } from '../review-policy.mjs';

// ── requirements ──────────────────────────────────────────────────────────────

test('requirements: visual design keywords', () => {
  const r = requirements('Create a visual design for the landing page');
  assert.equal(r.visual, true);
  assert.equal(r.audio, false);
  assert.equal(r.performance, false);
});

test('requirements: UI and HUD keywords', () => {
  const r = requirements('Update the UI layout and HUD overlay');
  assert.equal(r.visual, true);
  assert.equal(r.audio, false);
  assert.equal(r.performance, false);
});

test('requirements: FPS game counts as visual', () => {
  const r = requirements('Build an FPS game with weapon models');
  assert.equal(r.visual, true);
  assert.equal(r.audio, false);
  assert.equal(r.performance, false);
});

test('requirements: audio and Chinese 声音/音效', () => {
  const r1 = requirements('Add audio playback and sound effects');
  assert.equal(r1.audio, true);
  assert.equal(r1.visual, false);
  const r2 = requirements('调整声音和音效');
  assert.equal(r2.audio, true);
  assert.equal(r2.visual, false);
});

test('requirements: performance fps/frame time/latency', () => {
  const r1 = requirements('Reduce latency and improve frame time');
  assert.equal(r1.performance, true);
  const r2 = requirements('Optimize speed and perf');
  assert.equal(r2.performance, true);
});

test('requirements: FPS game visual + target 60 fps performance', () => {
  const r = requirements('FPS game that targets 60 fps');
  assert.equal(r.visual, true);
  assert.equal(r.performance, true);
});

test('requirements: "build" does not trigger visual (avoid UI false match)', () => {
  const r = requirements('Build a REST API for orders');
  assert.equal(r.visual, false);
  assert.equal(r.audio, false);
  assert.equal(r.performance, false);
});

test('requirements: "performance" does not match via substring "form"', () => {
  const r = requirements('Create a form for user input');
  assert.equal(r.performance, false);
  assert.equal(r.visual, false);
});

test('requirements: "audio" does not trigger via substring "ui"', () => {
  const r = requirements('Add audio narration to the tutorial');
  assert.equal(r.audio, true);
  assert.equal(r.visual, false);
});

test('requirements: plain API / code repair / test-only all false', () => {
  const r1 = requirements('Write a plain API endpoint');
  assert.deepEqual(r1, { visual: false, audio: false, performance: false });
  const r2 = requirements('Fix the code repair logic');
  assert.deepEqual(r2, { visual: false, audio: false, performance: false });
  const r3 = requirements('Add test-only helpers');
  assert.deepEqual(r3, { visual: false, audio: false, performance: false });
});

// ── failureKey ────────────────────────────────────────────────────────────────

test('failureKey: returns empty string when all steps succeed', () => {
  const steps = [
    { label: 'lint', exit: 0, timeout: false, aborted: false, output: 'ok' },
    { label: 'test', exit: 0, timeout: false, aborted: false, output: 'ok' },
  ];
  assert.equal(failureKey(steps), '');
});

test('failureKey: prefers specific failure line over generic summary', () => {
  const steps = [
    {
      label: 'unit',
      exit: 1,
      timeout: false,
      aborted: false,
      output: '✖ failing tests:\n\n✖ should parse JSON\n  AssertionError: expected true\n',
    },
  ];
  const key = failureKey(steps);
  assert.ok(key.startsWith('unit:'), 'key should start with label');
  assert.ok(key.includes('should parse JSON'), 'key should include specific test name');
  assert.ok(!key.includes('failing tests:'), 'key should not include generic summary');
});

test('failureKey: distinct failing test names produce distinct keys', () => {
  const s1 = [{ label: 'run', exit: 1, timeout: false, aborted: false, output: '✖ should load config\n' }];
  const s2 = [{ label: 'run', exit: 1, timeout: false, aborted: false, output: '✖ should save config\n' }];
  assert.notEqual(failureKey(s1), failureKey(s2));
});

test('failureKey: strips ANSI codes and volatile durations', () => {
  const steps = [
    {
      label: 'build',
      exit: 1,
      timeout: false,
      aborted: false,
      output: '\x1b[31mError:\x1b[0m Module not found (1234ms)\n',
    },
  ];
  const key = failureKey(steps);
  assert.ok(!key.includes('\x1b['), 'should not contain ANSI escape');
  assert.ok(!key.includes('1234ms'), 'should not contain duration');
  assert.ok(key.includes('Module not found'), 'should contain the error message');
});

test('failureKey: uses exit/timeout/aborted when no output', () => {
  const steps = [
    { label: 'deploy', exit: 137, timeout: false, aborted: false, output: '' },
  ];
  const key = failureKey(steps);
  assert.ok(key.startsWith('deploy:'), 'key should start with label');
  assert.ok(key.includes('137'), 'key should reference exit code');
});

test('failureKey: handles malformed rows gracefully', () => {
  const steps = [
    null,
    { label: 'ok', exit: 0, timeout: false, aborted: false, output: '' },
    { label: 'bad', exit: 1, timeout: false, aborted: false, output: 'FAIL something' },
  ];
  const key = failureKey(steps);
  assert.ok(key.startsWith('bad:'), 'should skip null and pass, return first real failure');
});

// ── verdict ───────────────────────────────────────────────────────────────────

test('verdict: blocked when quality is failed', () => {
  const needs = { visual: true, audio: false, performance: false };
  const reviews = { visual: 'pass' };
  assert.equal(verdict('failed', needs, reviews), 'blocked');
});

test('verdict: blocked when a required review is fail', () => {
  const needs = { visual: true, audio: false, performance: false };
  const reviews = { visual: 'fail' };
  assert.equal(verdict('passed', needs, reviews), 'blocked');
});

test('verdict: pending when required review is missing', () => {
  const needs = { visual: true, audio: false, performance: false };
  const reviews = {};
  assert.equal(verdict('passed', needs, reviews), 'pending');
});

test('verdict: accepted when quality passed and all required reviews pass', () => {
  const needs = { visual: true, audio: true, performance: false };
  const reviews = { visual: 'pass', audio: 'pass' };
  assert.equal(verdict('passed', needs, reviews), 'accepted');
});

test('verdict: pending when quality is not passed and no hard failure', () => {
  const needs = { visual: true, audio: false, performance: false };
  const reviews = { visual: 'pass' };
  assert.equal(verdict('running', needs, reviews), 'pending');
});
