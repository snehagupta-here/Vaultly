import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentProvider } from '@prisma/client';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import Razorpay = require('razorpay');

type RazorpaySdkError = {
  statusCode?: number;
  error?: {
    code?: string;
    description?: string;
    reason?: string;
  };
  message?: string;
};

@Injectable()
export class PaymentProviderService {
  constructor(private readonly config: ConfigService) {}

  async createOrder(
    provider: PaymentProvider,
    input: { amountMinor: number; currency: string; receipt: string },
  ) {
    if (!Number.isInteger(input.amountMinor) || input.amountMinor < 100) {
      throw new BadRequestException('Payment amount must be at least 100 paise');
    }

    if (provider === PaymentProvider.MOCK) {
      return {
        providerOrderId: `order_mock_${randomUUID()}`,
        amountMinor: input.amountMinor,
        currency: input.currency,
        publicKey: 'mock',
        checkoutMode: 'MOCK' as const,
      };
    }

    const keyId = this.config.get<string>('RAZORPAY_KEY_ID');
    const keySecret = this.config.get<string>('RAZORPAY_KEY_SECRET');
    if (!keyId || !keySecret) {
      throw new InternalServerErrorException(
        'Razorpay credentials are not configured',
      );
    }

    try {
      const client = new Razorpay({ key_id: keyId, key_secret: keySecret });
      const order = await client.orders.create({
        amount: input.amountMinor,
        currency: input.currency,
        receipt: input.receipt,
      });

      return {
        providerOrderId: order.id,
        amountMinor: Number(order.amount),
        currency: order.currency,
        publicKey: keyId,
        checkoutMode: 'RAZORPAY' as const,
      };
    } catch (error) {
      const razorpayError = error as RazorpaySdkError;
      if (razorpayError.statusCode === 401) {
        throw new UnauthorizedException('Razorpay authentication failed');
      }

      const message =
        razorpayError.error?.description ??
        razorpayError.error?.reason ??
        razorpayError.message ??
        'Razorpay order creation failed';
      throw new InternalServerErrorException(message);
    }
  }

  verifyCheckoutSignature(
    orderId: string,
    paymentId: string,
    signature: string,
  ) {
    const secret = this.config.getOrThrow<string>('RAZORPAY_KEY_SECRET');
    return this.verifyHmac(`${orderId}|${paymentId}`, signature, secret);
  }

  verifyWebhook(rawBody: Buffer, signature: string) {
    const secret = this.config.getOrThrow<string>('RAZORPAY_WEBHOOK_SECRET');
    return this.verifyHmac(rawBody, signature, secret);
  }

  private verifyHmac(value: string | Buffer, signature: string, secret: string) {
    const expected = createHmac('sha256', secret).update(value).digest('hex');
    const left = Buffer.from(expected, 'utf8');
    const right = Buffer.from(signature, 'utf8');
    return left.length === right.length && timingSafeEqual(left, right);
  }
}
