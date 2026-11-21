const mockOpen = jest.fn();

jest.mock('react-native-razorpay', () => ({
  __esModule: true,
  default: { open: mockOpen },
}));

import { openCheckout, PaymentCancelledError } from '../src/lib/razorpay';

beforeEach(() => {
  mockOpen.mockReset();
});

describe('openCheckout', () => {
  it('passes the order through to the native checkout', async () => {
    mockOpen.mockResolvedValue({
      razorpay_payment_id: 'pay_123',
      razorpay_order_id: 'order_abc',
      razorpay_signature: 'sig',
    });

    const result = await openCheckout({
      key: 'rzp_test_key',
      amount: 106000,
      orderId: 'order_abc',
      description: 'Coldplay',
      prefill: { name: 'Ramji', email: 'r@example.com', contact: '9876543210' },
    });

    expect(mockOpen).toHaveBeenCalledTimes(1);
    const options = mockOpen.mock.calls[0][0];
    expect(options.key).toBe('rzp_test_key');
    // The SDK takes paise; callers already convert rupees -> paise.
    expect(options.amount).toBe(106000);
    expect(options.order_id).toBe('order_abc');
    expect(options.currency).toBe('INR');
    expect(options.prefill).toEqual({ name: 'Ramji', email: 'r@example.com', contact: '9876543210' });
    expect(result.razorpay_payment_id).toBe('pay_123');
  });

  it('rounds the amount so the SDK never sees a float', async () => {
    mockOpen.mockResolvedValue({ razorpay_payment_id: 'pay_1' });
    await openCheckout({ key: 'k', amount: 105999.6 });
    expect(mockOpen.mock.calls[0][0].amount).toBe(106000);
  });

  it('maps a dismissal to PaymentCancelledError', async () => {
    mockOpen.mockRejectedValue({ code: 2, description: 'Payment cancelled by user' });
    await expect(openCheckout({ key: 'k', amount: 100 })).rejects.toBeInstanceOf(
      PaymentCancelledError,
    );
  });

  it('surfaces the provider description for real failures', async () => {
    mockOpen.mockRejectedValue({ code: 1, description: 'Card declined' });
    await expect(openCheckout({ key: 'k', amount: 100 })).rejects.toThrow('Card declined');
  });

  it('rejects when the provider returns no payment id', async () => {
    mockOpen.mockResolvedValue({});
    await expect(openCheckout({ key: 'k', amount: 100 })).rejects.toThrow(/reference/i);
  });
});
