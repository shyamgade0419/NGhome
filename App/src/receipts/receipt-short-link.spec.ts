import { isReceiptCode, makeReceiptCode, receiptLinkFor } from './receipt-link';
import { ReceiptsService } from './receipts.service';

const ID = '3b681fcc-1111-4222-8333-444455556666';
const env = { APP_URL: 'https://home.example.org/', RECEIPT_LINK_SECRET: 'r'.repeat(20) } as never;

/** One payment row that behaves like the database for the two calls the link needs. */
function store(receiptCode: string | null = null) {
  const row = { receiptCode };
  return {
    row,
    paymentSubmission: {
      updateMany: jest.fn(async ({ data }: { data: { receiptCode: string } }) => {
        row.receiptCode ??= data.receiptCode;
      }),
      findUnique: jest.fn(async () => ({ receiptCode: row.receiptCode })),
    },
  };
}

describe('short receipt link', () => {
  it('makes ten letters and digits, different each time', () => {
    const codes = new Set(Array.from({ length: 200 }, makeReceiptCode));
    expect(codes.size).toBe(200);
    for (const code of codes) expect(isReceiptCode(code)).toBe(true);
  });

  it('points at the web app and saves the code on the payment', async () => {
    const db = store();
    const url = await receiptLinkFor(db, { id: ID }, env);
    expect(url).toBe(`https://home.example.org/r/${db.row.receiptCode}`);
  });

  it('keeps the code a payment already has', async () => {
    const db = store('AbCdE12345');
    expect(await receiptLinkFor(db, { id: ID, receiptCode: 'AbCdE12345' }, env)).toBe('https://home.example.org/r/AbCdE12345');
    expect(db.paymentSubmission.updateMany).not.toHaveBeenCalled();
  });

  it.each([undefined, 'http://localhost:3001', 'home.example.org'])('sends the long link when the web address is %s', async (APP_URL) => {
    const db = store();
    const url = await receiptLinkFor(db, { id: ID }, { APP_URL, RECEIPT_LINK_SECRET: 'r'.repeat(20) } as never);
    expect(url).toContain('/api/v1/public/receipts/');
    expect(db.paymentSubmission.updateMany).not.toHaveBeenCalled();
  });

  it('sends the long link when the code cannot be saved', async () => {
    const db = store();
    db.paymentSubmission.updateMany.mockRejectedValue(new Error('down'));
    expect(await receiptLinkFor(db, { id: ID }, env)).toContain('/api/v1/public/receipts/');
  });
});

describe('opening a short receipt link', () => {
  it('looks up an approved payment by the code', async () => {
    const prisma = { paymentSubmission: { findFirst: jest.fn().mockResolvedValue(null) } };
    expect(await new ReceiptsService(prisma as never).forToken('AbCdE12345')).toBeNull();
    expect(prisma.paymentSubmission.findFirst.mock.calls[0][0].where).toEqual({ receiptCode: 'AbCdE12345', status: 'APPROVED' });
  });

  it.each(['', 'short', 'AbCdE1234!', undefined])('asks the database nothing for %s', async (token) => {
    const prisma = { paymentSubmission: { findFirst: jest.fn() } };
    expect(await new ReceiptsService(prisma as never).forToken(token)).toBeNull();
    expect(prisma.paymentSubmission.findFirst).not.toHaveBeenCalled();
  });
});
