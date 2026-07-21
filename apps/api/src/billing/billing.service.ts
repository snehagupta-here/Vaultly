import { BadRequestException, ConflictException, Injectable, NotFoundException, OnModuleInit, UnauthorizedException } from '@nestjs/common';
import { PaymentProvider, Prisma, PurchaseStatus } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { OutboxService } from '../outbox/outbox.service';
import { CreatePurchaseDto } from './dto/create-purchase.dto';
import { VerifyPaymentDto } from './dto/verify-payment.dto';
import { PaymentProviderService } from './payment-provider.service';

@Injectable()
export class BillingService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly providers: PaymentProviderService,
    private readonly outbox: OutboxService,
  ) {}

  async onModuleInit() {
    await this.prisma.plan.upsert({
      where: { code: 'FREE' }, update: {},
      create: { code: 'FREE', name: 'Free', description: ['50 vault items', 'Manual security scans', '30-day version history'], priceMinor: 0, credits: 5, displayOrder: 1 },
    });
    await this.prisma.plan.upsert({
      where: { code: 'PREMIUM' }, update: {},
      create: { code: 'PREMIUM', name: 'Premium', description: ['Unlimited vault items', 'Full version history', 'Advanced security scans', '100 scan credits'], priceMinor: 19900, credits: 100, isPopular: true, displayOrder: 2 },
    });
  }

  plans() { return this.prisma.plan.findMany({ where: { active: true }, orderBy: { displayOrder: 'asc' } }); }

  async status(userId: string) {
    const [subscription, balance, purchases] = await Promise.all([
      this.prisma.subscription.findFirst({ where: { userId, status: 'ACTIVE', expiresAt: { gt: new Date() } }, include: { plan: true }, orderBy: { expiresAt: 'desc' } }),
      this.prisma.creditBalance.findUnique({ where: { userId } }),
      this.prisma.purchase.findMany({ where: { userId }, include: { plan: true }, orderBy: { createdAt: 'desc' }, take: 20 }),
    ]);
    return { subscription, balance: balance ?? { totalCredits: 0, usedCredits: 0, remainingCredits: 0 }, purchases };
  }

  async createPurchase(userId: string, idempotencyKey: string | undefined, dto: CreatePurchaseDto) {
    if (!idempotencyKey || idempotencyKey.length < 8) throw new BadRequestException('Idempotency-Key header is required');
    const plan = await this.prisma.plan.findUnique({ where: { code: dto.planCode.toUpperCase() } });
    if (!plan || !plan.active || plan.priceMinor <= 0) throw new NotFoundException('Purchasable plan not found');

    const hash = createHash('sha256').update(JSON.stringify({ planCode: plan.code, provider: dto.provider })).digest('hex');
    const existingRecord = await this.prisma.idempotencyRecord.findUnique({
      where: { userId_scope_key: { userId, scope: 'billing.purchase', key: idempotencyKey } },
    });
    if (existingRecord) {
      if (existingRecord.requestHash !== hash) throw new ConflictException('Idempotency key was reused with a different request');
      const existingPurchase = await this.prisma.purchase.findFirst({ where: { userId, idempotencyKey }, include: { plan: true } });
      if (existingPurchase?.providerOrderId) return this.purchaseResponse(existingPurchase, existingPurchase.providerOrderId);
    }

    let purchase = await this.prisma.purchase.findFirst({ where: { userId, idempotencyKey }, include: { plan: true } });
    if (!purchase) {
      purchase = await this.prisma.$transaction(async (tx) => {
        await tx.idempotencyRecord.create({
          data: { userId, scope: 'billing.purchase', key: idempotencyKey, requestHash: hash, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) },
        });
        return tx.purchase.create({
          data: { userId, planId: plan.id, idempotencyKey, provider: dto.provider, amountMinor: plan.priceMinor, currency: plan.currency },
          include: { plan: true },
        });
      });
    }

    if (!purchase.providerOrderId) {
      const order = await this.providers.createOrder(dto.provider, { amountMinor: purchase.amountMinor, currency: purchase.currency, receipt: purchase.id });
      purchase = await this.prisma.purchase.update({ where: { id: purchase.id }, data: { providerOrderId: order.providerOrderId }, include: { plan: true } });
      return { ...this.purchaseResponse(purchase, order.providerOrderId), publicKey: order.publicKey, checkoutMode: order.checkoutMode };
    }
    return this.purchaseResponse(purchase, purchase.providerOrderId);
  }

  async completeMock(userId: string, purchaseId: string) {
    const purchase = await this.prisma.purchase.findFirst({ where: { id: purchaseId, userId, provider: 'MOCK' } });
    if (!purchase) throw new NotFoundException('Mock purchase not found');
    return this.completePurchase(purchase.id, `pay_mock_${randomUUID()}`);
  }

  async verifyRazorpay(userId: string, dto: VerifyPaymentDto) {
    const purchase = await this.prisma.purchase.findFirst({ where: { id: dto.purchaseId, userId, provider: 'RAZORPAY' } });
    if (!purchase || purchase.providerOrderId !== dto.providerOrderId) throw new NotFoundException('Purchase not found');
    if (!this.providers.verifyCheckoutSignature(dto.providerOrderId, dto.providerPaymentId, dto.signature)) {
      throw new BadRequestException('Payment signature is invalid');
    }
    return this.completePurchase(purchase.id, dto.providerPaymentId);
  }

  async processRazorpayWebhook(eventId: string, signature: string, rawBody: Buffer, body: Record<string, any>) {
    if (!this.providers.verifyWebhook(rawBody, signature)) throw new UnauthorizedException('Webhook signature is invalid');
    const existing = await this.prisma.paymentWebhookEvent.findUnique({ where: { provider_providerEventId: { provider: 'RAZORPAY', providerEventId: eventId } } });
    if (existing) return { duplicate: true };
    await this.prisma.paymentWebhookEvent.create({ data: { provider: 'RAZORPAY', providerEventId: eventId, eventType: String(body.event ?? 'unknown'), signature, payload: body as Prisma.InputJsonValue } });
    const payment = body?.payload?.payment?.entity;
    if (body.event === 'payment.captured' && payment?.order_id && payment?.id) {
      const purchase = await this.prisma.purchase.findUnique({ where: { providerOrderId: payment.order_id } });
      if (purchase) await this.completePurchase(purchase.id, payment.id);
    }
    await this.prisma.paymentWebhookEvent.update({ where: { provider_providerEventId: { provider: 'RAZORPAY', providerEventId: eventId } }, data: { processedAt: new Date() } });
    return { duplicate: false };
  }

  private purchaseResponse(purchase: any, providerOrderId: string) {
    return {
      id: purchase.id,
      purchaseId: purchase.id,
      status: purchase.status,
      amountMinor: purchase.amountMinor,
      amount: purchase.amountMinor,
      currency: purchase.currency,
      provider: purchase.provider,
      providerOrderId,
      orderId: providerOrderId,
      order_id: providerOrderId,
      plan: purchase.plan,
    };
  }

  private async completePurchase(purchaseId: string, providerPaymentId: string) {
    return this.prisma.$transaction(async (tx) => {
      const purchase = await tx.purchase.findUnique({ where: { id: purchaseId }, include: { plan: true } });
      if (!purchase) throw new NotFoundException('Purchase not found');
      if (purchase.status === PurchaseStatus.SUCCESS) return purchase;

      const updated = await tx.purchase.update({ where: { id: purchase.id }, data: { status: 'SUCCESS', providerPaymentId }, include: { plan: true } });
      await tx.subscription.updateMany({ where: { userId: purchase.userId, status: 'ACTIVE' }, data: { status: 'EXPIRED' } });
      await tx.subscription.create({
        data: { userId: purchase.userId, planId: purchase.planId, purchaseId: purchase.id, expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000) },
      });
      const balance = await tx.creditBalance.upsert({
        where: { userId: purchase.userId },
        create: { userId: purchase.userId, totalCredits: purchase.plan.credits, remainingCredits: purchase.plan.credits },
        update: { totalCredits: { increment: purchase.plan.credits }, remainingCredits: { increment: purchase.plan.credits } },
      });
      const before = balance.remainingCredits - purchase.plan.credits;
      await tx.creditTransaction.create({
        data: { userId: purchase.userId, transactionType: 'CREDIT', amount: purchase.plan.credits, balanceBefore: before, balanceAfter: balance.remainingCredits, referenceType: 'SUBSCRIPTION_PURCHASE', referenceId: purchase.id, purchaseId: purchase.id },
      });
      await tx.auditLog.create({ data: { userId: purchase.userId, action: 'payment.succeeded', entityType: 'Purchase', entityId: purchase.id, metadata: { planCode: purchase.plan.code } } });
      await this.outbox.enqueue({ eventType: 'payment.succeeded', aggregateType: 'Purchase', aggregateId: purchase.id, userId: purchase.userId, payload: { purchaseId: purchase.id, userId: purchase.userId, planCode: purchase.plan.code } }, tx);
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }
}
