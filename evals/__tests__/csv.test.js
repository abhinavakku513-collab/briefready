import { describe, it, expect } from 'vitest';
import { parseCsv, parseCsvObjects } from '../csv.js';

describe('parseCsv', () => {
  it.each([
    ['plain fields', 'a,b\n1,2\n', [['a', 'b'], ['1', '2']]],
    ['no newline at the end', 'a,b\n1,2', [['a', 'b'], ['1', '2']]],
    ['commas inside quotes', '1,"Home, About, Contact",2', [['1', 'Home, About, Contact', '2']]],
    ['doubled quotes', '"{""budget"": ""missing""}",x', [['{"budget": "missing"}', 'x']]],
    ['a field that is only an escaped quote', '"""",x', [['"', 'x']]],
    ['newlines inside quotes', '1,"line one\nline two\r\nline three"\n2,b', [['1', 'line one\nline two\r\nline three'], ['2', 'b']]],
    ['empty fields, also at the end', 'a,,""\n,,', [['a', '', ''], ['', '', '']]],
    ['CRLF line ends', 'a,b\r\n1,"2"\r\n', [['a', 'b'], ['1', '2']]],
    ['CR-only line ends', 'a,b\r1,2\r', [['a', 'b'], ['1', '2']]],
    ['a byte order mark', '﻿id,x', [['id', 'x']]],
    ['blank lines', 'a,b\n\n1,2\n\n', [['a', 'b'], ['1', '2']]],
    ['spaces kept as they are', ' a , b ', [[' a ', ' b ']]],
    ['a quote inside an unquoted field', '5" screen,x', [['5" screen', 'x']]],
    ['empty input', '', []],
  ])('%s', (_name, src, expected) => {
    expect(parseCsv(src)).toEqual(expected);
  });

  it('rejects a quoted field that is never closed, naming the line it starts on', () => {
    expect(() => parseCsv('a,b\n1,"oops\n2,c\n')).toThrow(/line 2/);
  });
});

describe('parseCsvObjects', () => {
  it('keys each record by the header', () => {
    expect(parseCsvObjects('id,text\nT01,"a, b"')).toEqual([{ id: 'T01', text: 'a, b' }]);
  });
  it('rejects a record with the wrong number of fields, so an unquoted comma is not lost', () => {
    expect(() => parseCsvObjects('id,text\nT01,a, b')).toThrow(/"T01" has 3 fields/);
  });
});
