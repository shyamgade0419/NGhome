// The app is used in India, and date bugs that only show east of UTC pass on a UTC machine. Run in IST.
process.env.TZ = 'Asia/Kolkata';

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { localDay, localMonth } from '../lib/localDay.ts';

test('the zone really is IST', () => {
  assert.equal(new Date('2026-06-15T00:00:00Z').getTimezoneOffset(), -330);
});

test('before 05:30 it is already today, not yesterday', () => {
  const now = new Date('2026-12-14T19:00:00Z'); // 15 Dec, 00:30 IST
  assert.equal(localDay(now), '2026-12-15');
});

test('on the 1st before 05:30 it is already this month', () => {
  const now = new Date('2026-12-31T23:59:00Z'); // 1 Jan, 05:29 IST
  assert.equal(localDay(now), '2027-01-01');
  assert.equal(localMonth(now), '2027-01');
});

test('screens do not build "today" or "this month" from the UTC date', () => {
  const screens = [
    '(dashboard)/billing/[id]',
    '(dashboard)/billing/discounts',
    '(dashboard)/billing/my',
    '(dashboard)/billing/opening',
    '(dashboard)/meetings',
    '(dashboard)/salaries',
    '(dashboard)/settings',
    '(dashboard)/water',
    'platform/contacts',
  ];
  const utcNow = /new Date\(\)\s*\.toISOString\(\)\s*\.(slice|split|substring)/;
  const bad = screens.filter((s) => utcNow.test(readFileSync(new URL(`../app/${s}/page.tsx`, import.meta.url), 'utf8')));
  assert.deepEqual(bad, []);
});
