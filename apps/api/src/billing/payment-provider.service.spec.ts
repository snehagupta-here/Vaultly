import { ConfigService } from '@nestjs/config';
import { PaymentProvider } from '@prisma/client';
import { createHmac } from 'node:crypto';
import { PaymentProviderService } from './payment-provider.service';

describe('PaymentProviderService', () => {
  const secret = 'test-secret';
  const config = {
    get: (key: string) =>
      key === 'RAZORPAY_KEY_SECRET'
        ? secret
        : key === 'RAZORPAY_KEY_ID'
          ? 'rzp_test_example'
          : undefined,
    getOrThrow: (key: string) => {
      if (
        key === 'RAZORPAY_KEY_SECRET' ||
        key === 'RAZORPAY_WEBHOOK_SECRET'
      ) {
        return secret;
      }
      throw new Error(key);
    },
  } as unknown as ConfigService;
  const service = new PaymentProviderService(config);

  it('verifies checkout HMAC', () => {
    const signature = createHmac('sha256', secret)
      .update('order_1|pay_1')
      .digest('hex');
    expect(
      service.verifyCheckoutSignature('order_1', 'pay_1', signature),
    ).toBe(true);
  });

  it('rejects wrong HMAC', () =>
    expect(
      service.verifyCheckoutSignature('order_1', 'pay_1', 'bad'),
    ).toBe(false));

  it('rejects order amounts below 100 paise', async () => {
    await expect(
      service.createOrder(PaymentProvider.RAZORPAY, {
        amountMinor: 99,
        currency: 'INR',
        receipt: 'purchase_1',
      }),
    ).rejects.toThrow('Payment amount must be at least 100 paise');
  });

  it('creates a mock order without external network access', async () => {
    const order = await service.createOrder(PaymentProvider.MOCK, {
      amountMinor: 100,
      currency: 'INR',
      receipt: 'purchase_1',
    });
    expect(order.providerOrderId).toMatch(/^order_mock_/);
    expect(order.amountMinor).toBe(100);
  });
});
