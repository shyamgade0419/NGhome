import { maintenanceSheetFileName } from '@/utils/sheetFileName';

describe('maintenanceSheetFileName', () => {
  it('names the billing month, then the day and time', () => {
    expect(maintenanceSheetFileName('November 2026', new Date(2026, 11, 6, 14, 32))).toBe(
      'Maintenance-Sheet_November-2026_06-Dec-2026_1432.pdf',
    );
  });
  it('keeps the name safe to save', () => {
    expect(maintenanceSheetFileName('Opening balance / old', new Date(2026, 0, 2, 3, 4))).toBe(
      'Maintenance-Sheet_Opening-balance-old_02-Jan-2026_0304.pdf',
    );
  });
});
