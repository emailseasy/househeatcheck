import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, CsvError } from '../src/engine/csv.js';

test('quoted fields: embedded delimiter, escaped quotes, CRLF', () => {
  const { rows } = parseCsv('a,"b,c","say ""hi"""\r\n1,2,3\r\n');
  assert.deepEqual(rows, [
    ['a', 'b,c', 'say "hi"'],
    ['1', '2', '3'],
  ]);
});

test('BOM is stripped and blank lines are skipped', () => {
  const { rows } = parseCsv('﻿date,kwh\n\n2025-01-01,3\n   \n');
  assert.deepEqual(rows, [
    ['date', 'kwh'],
    ['2025-01-01', '3'],
  ]);
});

test('semicolon and tab delimiters are sniffed', () => {
  assert.deepEqual(parseCsv('a;b;c\n1;2;3').rows[1], ['1', '2', '3']);
  assert.equal(parseCsv('a\tb\n1\t2').delimiter, '\t');
});

test('newline inside a quoted field stays in the field', () => {
  const { rows } = parseCsv('a,b\n"line1\nline2",2');
  assert.deepEqual(rows[1], ['line1\nline2', '2']);
});

test('unclosed quote raises an actionable CsvError', () => {
  assert.throws(() => parseCsv('a,b\n"oops,2\n3,4'), CsvError);
});
