import { breakdownLines, breakdownOf } from './bill-breakdown';
import { publishedMessage } from '../whatsapp/whatsapp-messages';
import { renderBreakdown } from '../receipts/receipt-page';

const d = (n: number) => ({ toNumber: () => n });
const bill = { flatId: 'f', billingPeriodId: 'p', baseAmount: d(2000), waterCharges: d(350), adjustments: d(0), lateFee: d(0), otherCharges: d(0), totalAmount: d(2350) };
const reading = { flatId: 'f', billingPeriodId: 'p', openingReading: d(120), closingReading: d(127.5), consumption: d(7.5), unit: 'KL' };

describe('bill breakdown', () => {
  it('lists maintenance, the meter, the water charge and the total', () => {
    const lines = breakdownLines(breakdownOf(bill, reading));
    expect(lines).toEqual([
      '*Bill breakdown*',
      'General Maintenance: ₹2,000',
      'Previous Reading: 120',
      'Current Reading: 127.5',
      'Units Consumed: 7.5 KL',
      'Water Charge: ₹350',
      '*Total: ₹2,350*',
    ]);
  });

  it('leaves the meter out when there is no reading and no water charge', () => {
    const lines = breakdownLines(breakdownOf({ ...bill, waterCharges: d(0), totalAmount: d(2000) }, null));
    expect(lines).toEqual(['*Bill breakdown*', 'General Maintenance: ₹2,000', '*Total: ₹2,000*']);
  });

  it('shows a fine and a discount only when they are there', () => {
    const lines = breakdownLines(breakdownOf({ ...bill, lateFee: d(100), adjustments: d(-50), totalAmount: d(2400) }, reading));
    expect(lines).toContain('Late fine: ₹100');
    expect(lines).toContain('Discount: -₹50');
  });

  it('goes into the bill-ready message and the receipt', () => {
    const b = breakdownOf(bill, reading);
    const text = publishedMessage({ name: 'Asha', flat: 'A-101', month: 'November 2026', pending: 2350, dueDate: '10 Dec', society: 'Soc', breakdown: b });
    expect(text).toContain('Previous Reading: 120');
    expect(text).toContain('Amount due: *₹2,350*');
    const html = renderBreakdown('November 2026', b);
    expect(html).toContain('Total Units Consumed');
    expect(html).toContain('Water Charge');
  });
});
