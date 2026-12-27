const { test } = require('node:test');
const assert = require('node:assert/strict');
const { merge } = require('./ledger.js');

test('empty input returns empty result', () => {
  const r = merge([], '');
  assert.deepEqual(r.rows, []);
  assert.equal(r.duplicates, 0);
  assert.equal(r.errors, 0);
});

test('simple CSV with header', () => {
  const csv = 'id,name,amount\n1,Alice,100\n2,Bob,200';
  const r = merge([], csv);
  assert.equal(r.rows.length, 2);
  assert.deepEqual(r.rows[0], { id: '1', name: 'Alice', amount: 100 });
  assert.deepEqual(r.rows[1], { id: '2', name: 'Bob', amount: 200 });
  assert.equal(r.duplicates, 0);
  assert.equal(r.errors, 0);
});

test('CSV without header treated as data', () => {
  const csv = '1,Alice,100\n2,Bob,200';
  const r = merge([], csv);
  assert.equal(r.rows.length, 2);
  assert.deepEqual(r.rows[0], { id: '1', name: 'Alice', amount: 100 });
});

test('CRLF line endings handled', () => {
  const csv = 'id,name,amount\r\n1,Alice,100\r\n2,Bob,200';
  const r = merge([], csv);
  assert.equal(r.rows.length, 2);
  assert.deepEqual(r.rows[0], { id: '1', name: 'Alice', amount: 100 });
});

test('blank lines ignored', () => {
  const csv = 'id,name,amount\n\n1,Alice,100\n\n\n2,Bob,200\n\n';
  const r = merge([], csv);
  assert.equal(r.rows.length, 2);
  assert.equal(r.errors, 0);
});

test('fields are trimmed', () => {
  const csv = 'id,name,amount\n  1 , Alice , 100 ';
  const r = merge([], csv);
  assert.deepEqual(r.rows[0], { id: '1', name: 'Alice', amount: 100 });
});

test('empty id is an error', () => {
  const csv = 'id,name,amount\n,Alice,100';
  const r = merge([], csv);
  assert.equal(r.rows.length, 0);
  assert.equal(r.errors, 1);
});

test('empty name is an error', () => {
  const csv = 'id,name,amount\n1,,100';
  const r = merge([], csv);
  assert.equal(r.rows.length, 0);
  assert.equal(r.errors, 1);
});

test('empty amount is an error', () => {
  const csv = 'id,name,amount\n1,Alice,';
  const r = merge([], csv);
  assert.equal(r.rows.length, 0);
  assert.equal(r.errors, 1);
});

test('non-finite amount is an error', () => {
  const csv = 'id,name,amount\n1,Alice,abc';
  const r = merge([], csv);
  assert.equal(r.rows.length, 0);
  assert.equal(r.errors, 1);
});

test('negative amount is an error', () => {
  const csv = 'id,name,amount\n1,Alice,-5';
  const r = merge([], csv);
  assert.equal(r.rows.length, 0);
  assert.equal(r.errors, 1);
});

test('duplicate id within batch is counted and skipped', () => {
  const csv = 'id,name,amount\n1,Alice,100\n1,Bob,200';
  const r = merge([], csv);
  assert.equal(r.rows.length, 1);
  assert.equal(r.duplicates, 1);
  assert.deepEqual(r.rows[0], { id: '1', name: 'Alice', amount: 100 });
});

test('duplicate id against existing rows is counted and skipped', () => {
  const existing = [{ id: '1', name: 'Alice', amount: 100 }];
  const csv = 'id,name,amount\n1,Bob,200\n2,Carol,300';
  const r = merge(existing, csv);
  // existing record preserved first, then only the non-duplicate new row
  assert.equal(r.rows.length, 2);
  assert.equal(r.duplicates, 1);
  assert.deepEqual(r.rows[0], { id: '1', name: 'Alice', amount: 100 });
  assert.deepEqual(r.rows[1], { id: '2', name: 'Carol', amount: 300 });
});

test('duplicate detection is case-sensitive', () => {
  const existing = [{ id: 'abc', name: 'Alice', amount: 100 }];
  const csv = 'id,name,amount\nABC,Bob,200';
  const r = merge(existing, csv);
  // 'ABC' !== 'abc', so both rows are kept; no duplicate
  assert.equal(r.rows.length, 2);
  assert.equal(r.duplicates, 0);
  assert.deepEqual(r.rows[0], { id: 'abc', name: 'Alice', amount: 100 });
  assert.deepEqual(r.rows[1], { id: 'ABC', name: 'Bob', amount: 200 });
});

test('blank CSV with existing data returns existing rows unchanged', () => {
  const existing = [
    { id: '1', name: 'Alice', amount: 100 },
    { id: '2', name: 'Bob', amount: 200 },
  ];
  const r = merge(existing, '');
  assert.equal(r.rows.length, 2);
  assert.deepEqual(r.rows[0], { id: '1', name: 'Alice', amount: 100 });
  assert.deepEqual(r.rows[1], { id: '2', name: 'Bob', amount: 200 });
  assert.equal(r.duplicates, 0);
  assert.equal(r.errors, 0);
});

test('existing rows are preserved in output', () => {
  const existing = [{ id: '1', name: 'Alice', amount: 100 }];
  const csv = 'id,name,amount\n2,Bob,200';
  const r = merge(existing, csv);
  assert.equal(r.rows.length, 2);
  assert.deepEqual(r.rows[0], { id: '1', name: 'Alice', amount: 100 });
  assert.deepEqual(r.rows[1], { id: '2', name: 'Bob', amount: 200 });
});

test('multiple errors counted correctly', () => {
  const csv = 'id,name,amount\n,Alice,100\n1,,200\n2,Bob,\n3,Carol,abc\n4,Dave,-1';
  const r = merge([], csv);
  assert.equal(r.rows.length, 0);
  assert.equal(r.errors, 5);
});

test('mixed valid and invalid rows', () => {
  const csv = 'id,name,amount\n1,Alice,100\n,Bad,200\n2,Bob,300';
  const r = merge([], csv);
  assert.equal(r.rows.length, 2);
  assert.equal(r.errors, 1);
});

test('amount is parsed as number', () => {
  const csv = 'id,name,amount\n1,Alice,99.99';
  const r = merge([], csv);
  assert.equal(r.rows[0].amount, 99.99);
  assert.equal(typeof r.rows[0].amount, 'number');
});

test('zero amount is valid', () => {
  const csv = 'id,name,amount\n1,Alice,0';
  const r = merge([], csv);
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].amount, 0);
});

test('input rows are not modified', () => {
  const existing = [{ id: '1', name: 'Alice', amount: 100 }];
  const frozen = Object.freeze(existing[0]);
  const csv = 'id,name,amount\n2,Bob,200';
  merge(existing, csv);
  assert.equal(existing[0], frozen);
});