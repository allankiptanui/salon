import { describe, expect, it } from 'vitest';
import { csvCell, toCsv } from '@/lib/salon/csv';

describe('CSV export safety', () => {
  it.each(['=1+1', '+SUM(A1:A2)', '-2+3', '@SUM(A1:A2)', '\tformula', '\rformula'])(
    'neutralizes spreadsheet formulas beginning with %s',
    (value) => {
      expect(csvCell(value)).toBe(`'${value}`);
    }
  );

  it('quotes a carriage-return-prefixed formula after neutralizing it', () => {
    expect(csvCell('\\rformula')).toBe(`"'\\rformula"`);
  });

  it('quotes and escapes CSV delimiters', () => {
    expect(csvCell('Daisy, "Melly"')).toBe('"Daisy, ""Melly"""');
  });

  it('serializes rows with a trailing CRLF', () => {
    expect(toCsv(['name', 'amount'], [['Beard Trim', 600]])).toBe('name,amount\r\nBeard Trim,600\r\n');
  });
});
