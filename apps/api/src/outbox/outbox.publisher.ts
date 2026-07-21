import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { QueueService } from '../queue/queue.service';

@Injectable()
export class OutboxPublisher {
  private readonly logger = new Logger(OutboxPublisher.name);
  private running = false;

  constructor(private readonly prisma: PrismaService, private readonly queues: QueueService) {}

  @Interval(2_000)
  async publishPending() {
    if (this.running) return;
    this.running = true;
    try {
      const events = await this.prisma.outboxEvent.findMany({
        where: { status: 'PENDING', availableAt: { lte: new Date() } },
        orderBy: { createdAt: 'asc' },
        take: 25,
      });
      for (const event of events) {
        try {
          await this.queues.addDomainEvent({
            id: event.id,
            eventType: event.eventType,
            aggregateId: event.aggregateId,
            userId: event.userId,
            payload: event.payload,
          });
          await this.prisma.outboxEvent.update({
            where: { id: event.id },
            data: { status: 'PUBLISHED', publishedAt: new Date(), attempts: { increment: 1 }, lastError: null },
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Unknown queue error';
          await this.prisma.outboxEvent.update({
            where: { id: event.id },
            data: {
              attempts: { increment: 1 },
              lastError: message,
              availableAt: new Date(Date.now() + 5_000),
            },
          });
          this.logger.error(`Unable to publish ${event.id}: ${message}`);
        }
      }
    } finally {
      this.running = false;
    }
  }
}
