import test from 'node:test';
import assert from 'node:assert/strict';
import { reportFileTitle, shortDay, periodLine, addressLine, sheetFileTitle } from '../lib/monthlyReport.ts';

test('the PDF title carries the month and the time it was made', () => {
  assert.equal(reportFileTitle('November 2026', new Date(2026, 11, 6, 14, 32)), 'Monthly-Report_November-2026_06-Dec-2026_1432');
});
test('days are short', () => {
  assert.equal(shortDay('2026-11-10'), '10 Nov');
});

test('the period is the whole month and the address skips blanks', () => {
  assert.equal(periodLine(2026, 11), 'For the period 1 November 2026 to 30 November 2026');
  assert.equal(addressLine({ address: 'Plot 1,', city: 'Hyderabad', pincode: '500084' }), 'Plot 1, Hyderabad – 500084');
  assert.equal(sheetFileTitle('November 2026', new Date(2026, 11, 6, 14, 32)), 'Maintenance-Sheet_November-2026_06-Dec-2026_1432');
});
