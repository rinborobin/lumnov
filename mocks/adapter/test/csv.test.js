import { describe, expect, it } from 'vitest';
import { parseCsv } from '../src/csv.js';

describe('parseCsv', () => {
  it('reads a header and rows', () => {
    expect(parseCsv('id,name\n1,Sophea\n2,Dara\n')).toEqual([
      { id: '1', name: 'Sophea' },
      { id: '2', name: 'Dara' },
    ]);
  });

  it('handles quotes, escaped quotes, delimiters and line breaks inside quotes', () => {
    const text = 'id,note\n1,"House 12, St. 289"\n2,"said ""hello"""\n3,"two\nlines"\n';
    expect(parseCsv(text).map((r) => r.note)).toEqual(['House 12, St. 289', 'said "hello"', 'two\nlines']);
  });

  it('handles a BOM, CRLF line ends, blank lines and short rows', () => {
    const text = '﻿id,name,extra\r\n1,Sophea\r\n\r\n2,Dara,x\r\n';
    expect(parseCsv(text)).toEqual([
      { id: '1', name: 'Sophea', extra: '' },
      { id: '2', name: 'Dara', extra: 'x' },
    ]);
  });

  it('guesses semicolon and tab delimiters from the header', () => {
    expect(parseCsv('id;name\n1;Sophea')).toEqual([{ id: '1', name: 'Sophea' }]);
    expect(parseCsv('id\tname\n1\tSophea')).toEqual([{ id: '1', name: 'Sophea' }]);
  });

  it('keeps Khmer text intact', () => {
    expect(parseCsv('nameKh\nចាន់ សុភា')[0].nameKh).toBe('ចាន់ សុភា');
  });
});
