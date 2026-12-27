import { test } from 'node:test';
import assert from 'node:assert/strict';
import { auditCsv, parseCsv } from '../csv-audit.mjs';

const B = '\uFEFF';

test('BOM UTF-8', () => {
  assert.deepEqual(parseCsv(B + 'a,b\n1,2\n'), [['a','b'],['1','2']]);
});

test('reject a"b', () => assert.throws(() => parseCsv('a"b\n')));
test('reject "a"x', () => assert.throws(() => parseCsv('"a"x\n')));
test('reject unclosed', () => assert.throws(() => parseCsv('"abc\n')));
test('reject bare CR', () => assert.throws(() => parseCsv('a\rb\n')));

test('quoted empty', () => assert.deepEqual(parseCsv('"",x\n'), [['','x']]));
test('escaped quote', () => assert.deepEqual(parseCsv('"a""b"\n'), [['a"b']]));
test('multiline', () => assert.deepEqual(parseCsv('"a\nb",c\n'), [['a\nb','c']]));
test('CRLF', () => assert.deepEqual(parseCsv('a,b\r\n1,2\r\n'), [['a','b'],['1','2']]));
test('LF', () => assert.deepEqual(parseCsv('a,b\n1,2\n'), [['a','b'],['1','2']]));
test('no trailing newline', () => assert.deepEqual(parseCsv('a,b\n1,2'), [['a','b'],['1','2']]));

test('>5000 rows', () => {
  const rows = Array.from({ length: 5001 }, (_, i) => `r${i}`).join('\n');
  assert.throws(() => parseCsv(rows + '\n'));
});

test('>64 cols', () => {
  const cols = Array.from({ length: 65 }, (_, i) => `c${i}`).join(',');
  assert.throws(() => parseCsv(cols + '\n'));
});

test('>1MiB', () => {
  assert.throws(() => parseCsv('x'.repeat(1048577) + '\n'));
});

test('audit ok', () => {
  const m = [['a','b'],['1','2'],['3','4']];
  assert.equal(auditCsv('a,b\n1,2\n3,4\n', m).code, 'ok');
});

test('audit duplicate', () => {
  const m = [['a','b'],['1','2'],['3','4']];
  assert.equal(auditCsv('a,b\n1,2\n1,2\n', m).code, 'duplicate');
});

test('audit missing', () => {
  const m = [['a','b'],['1','2'],['3','4']];
  assert.equal(auditCsv('a,b\n1,2\n', m).code, 'missing');
});

test('audit extra', () => {
  const m = [['a','b'],['1','2']];
  assert.equal(auditCsv('a,b\n1,2\n3,4\n', m).code, 'extra');
});

test('audit header', () => {
  const m = [['a','b'],['1','2']];
  assert.equal(auditCsv('x,y\n1,2\n', m).code, 'header');
});

test('audit mismatch', () => {
  const m = [['a','b'],['1','2']];
  assert.equal(auditCsv('a,b\n1,3\n', m).code, 'mismatch');
});

test('audit format', () => {
  assert.equal(auditCsv('a"b\n', [['a','b']]).code, 'format');
});
