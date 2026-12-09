import test from 'node:test';
import assert from 'node:assert/strict';
import { reportFileTitle, shortDay } from '../lib/monthlyReport.ts';

test('the PDF title carries the month and the time it was made', () => {
  assert.equal(reportFileTitle('November 2026', new Date(2026, 11, 6, 14, 32)), 'Monthly-Report_November-2026_06-Dec-2026_1432');
});
test('days are short', () => {
  assert.equal(shortDay('2026-11-10'), '10 Nov');
});
