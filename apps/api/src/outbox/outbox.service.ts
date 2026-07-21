import { Injectable } from '@nestjs/common';
import type { Prisma, PrismaClient } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

type TransactionClient = Prisma.TransactionClient | PrismaClient;

@Injectable()
export class OutboxService {
  constructor(private readonly prisma: PrismaService) {}

  enqueue(input: {
    eventType: string;
    aggregateType: string;
    aggregateId: string;
    userId?: string;
    payload: Prisma.InputJsonValue;
  }, tx: TransactionClient = this.prisma) {
    return tx.outboxEvent.create({ data: input });
  }
}
