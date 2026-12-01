/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Picked and default dates go to the server as the phone's calendar day. Jest runs in IST (jest.global-setup.js),
 * where formatting with toISOString() gives the day before for local midnight and until 05:30.
 */

import React from 'react';
import { TextInput } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('@/api/endpoints/payments.api', () => ({ paymentsApi: { recordPayment: jest.fn() } }));
jest.mock('@/api/endpoints/accounts.api', () => ({ accountsApi: { list: jest.fn(async () => []) } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

import { RecordPaymentModal } from '@/components/billing/RecordPaymentModal';
import { localDay } from '@/utils/localDay';
import { validPaymentDate } from '@/utils/reminders';

// 02:00 on 1 December in India, which is still 30 November in UTC.
const earlyMorning = new Date('2026-11-30T20:30:00Z');

afterEach(() => {
  jest.useRealTimers();
});

it('runs in India time, without which these tests prove nothing', () => {
  expect(new Date(2026, 0, 1).getTimezoneOffset()).toBe(-330);
});

describe('localDay', () => {
  it('keeps the day of a date picked at local midnight', () => {
    expect(localDay(new Date(2026, 11, 10))).toBe('2026-12-10');
    expect(localDay(new Date(2026, 0, 1))).toBe('2026-01-01');
    expect(localDay(new Date(2026, 2, 31, 23, 30))).toBe('2026-03-31');
  });

  it('means today when given nothing, also before 05:30', () => {
    jest.useFakeTimers().setSystemTime(earlyMorning);
    expect(localDay()).toBe('2026-12-01');
  });
});

describe('before 05:30', () => {
  it('accepts a payment made today and refuses tomorrow', () => {
    expect(validPaymentDate('2026-12-01', earlyMorning)).toBe(true);
    expect(validPaymentDate('2026-12-02', earlyMorning)).toBe(false);
  });

  it('starts "Mark as paid" on today', async () => {
    jest.useFakeTimers().setSystemTime(earlyMorning);
    const bill = { id: 'b1', flatCode: 'A-101', invoiceNumber: 'INV-1', pendingAmount: '3500' } as never;
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    let tree!: any;
    await act(async () => {
      tree = TestRenderer.create(
        <QueryClientProvider client={qc}>
          <RecordPaymentModal bill={bill} periodId="p1" onClose={jest.fn()} />
        </QueryClientProvider>,
      );
    });
    const date = tree.root.findAllByType(TextInput).find((n: any) => n.props.accessibilityLabel === 'Date paid');
    expect(date?.props.value).toBe('2026-12-01');
    await act(async () => {
      tree.unmount();
    });
    qc.clear();
  });
});
