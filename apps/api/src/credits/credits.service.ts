import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { OutboxService } from '../outbox/outbox.service';
import { DebitCreditsDto } from './dto/debit-credits.dto';

@Injectable()
export class CreditsService {
  constructor(private readonly prisma: PrismaService, private readonly outbox: OutboxService) {}

  async debit(userId: string, idempotencyKey: string | undefined, dto: DebitCreditsDto) {
    if (!idempotencyKey || idempotencyKey.length < 8) throw new BadRequestException('Idempotency-Key header is required');
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.creditTransaction.findUnique({ where: { userId_idempotencyKey: { userId, idempotencyKey } } });
      if (existing) return existing;
      await tx.creditBalance.upsert({ where: { userId }, create: { userId }, update: {} });
      await tx.$queryRaw`SELECT id FROM "CreditBalance" WHERE "userId" = ${userId} FOR UPDATE`;
      const balance = await tx.creditBalance.findUniqueOrThrow({ where: { userId } });
      if (balance.remainingCredits < dto.amount) throw new BadRequestException('Insufficient credits');
      const updated = await tx.creditBalance.update({
        where: { userId },
        data: { usedCredits: { increment: dto.amount }, remainingCredits: { decrement: dto.amount } },
      });
      const transaction = await tx.creditTransaction.create({
        data: {
          userId, transactionType: 'DEBIT', amount: dto.amount,
          balanceBefore: balance.remainingCredits, balanceAfter: updated.remainingCredits,
          referenceType: dto.referenceType, referenceId: dto.referenceId, idempotencyKey,
        },
      });
      await this.outbox.enqueue({ eventType: 'credits.debited', aggregateType: 'CreditTransaction', aggregateId: transaction.id, userId, payload: { transactionId: transaction.id, userId, amount: dto.amount } }, tx);
      return transaction;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async ledger(userId: string) {
    const [balance, transactions] = await Promise.all([
      this.prisma.creditBalance.findUnique({ where: { userId } }),
      this.prisma.creditTransaction.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 100 }),
    ]);
    return { balance: balance ?? { totalCredits: 0, usedCredits: 0, remainingCredits: 0 }, transactions };
  }
}
