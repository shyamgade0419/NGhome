import { BillingController } from './billing.controller';

function make() {
  const billing = { findBillById: jest.fn().mockResolvedValue({ id: 'b1' }) };
  const controller = Object.assign(Object.create(BillingController.prototype), { billingService: billing });
  return { billing, controller };
}

describe('who may open a bill', () => {
  it.each(['SOCIETY_ADMIN', 'SOCIETY_ACCOUNTANT'])('lets the %s open any flat\'s bill', async (currentRole) => {
    const { billing, controller } = make();
    await controller.findBill('s1', { currentRole }, 'b1');
    expect(billing.findBillById).toHaveBeenCalledWith('s1', 'b1');
  });

  it.each(['RESIDENT', 'COMMITTEE_MEMBER', 'SOCIETY_STAFF'])('limits a %s to their own flat', async (currentRole) => {
    const { billing, controller } = make();
    await controller.findBill('s1', { currentRole, flatId: 'f1' }, 'b1');
    expect(billing.findBillById).toHaveBeenCalledWith('s1', 'b1', 'f1');
  });

  it('shows nothing to a member without a flat, on either address', () => {
    const { billing, controller } = make();
    const user = { currentRole: 'RESIDENT' };
    expect(() => controller.findBill('s1', user, 'b1')).toThrow('Bill not found');
    expect(() => controller.findMyBill('s1', user, 'b1')).toThrow('Bill not found');
    expect(billing.findBillById).not.toHaveBeenCalled();
  });
});
