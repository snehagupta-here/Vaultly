import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Job, Worker } from 'bullmq';
import Redis from 'ioredis';
import { PrismaService } from '../prisma/prisma.service';
import { DEAD_LETTER_QUEUE, DOMAIN_EVENTS_QUEUE } from '../queue/queue.constants';
import { QueueService } from '../queue/queue.service';
import { SecurityService } from '../security/security.service';
import { NotificationsService } from '../notifications/notifications.service';

type DomainEvent = { id: string; eventType: string; aggregateId: string; userId?: string | null; payload: Record<string, unknown> };

@Injectable()
export class DomainEventsWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DomainEventsWorker.name);
  private readonly connection: Redis;
  private worker?: Worker<DomainEvent>;

  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly queues: QueueService,
    private readonly security: SecurityService,
    private readonly notifications: NotificationsService,
  ) {
    this.connection = new Redis(config.get<string>('REDIS_URL', 'redis://localhost:6379'), { maxRetriesPerRequest: null });
  }

  onModuleInit() {
    this.worker = new Worker<DomainEvent>(DOMAIN_EVENTS_QUEUE, (job) => this.handle(job), {
      connection: this.connection,
      concurrency: 3,
    });
    this.worker.on('completed', (job) => this.logger.log(`Processed ${job.name} (${job.id})`));
    this.worker.on('failed', async (job, error) => {
      this.logger.error(`Failed ${job?.name}: ${error.message}`);
      if (job && job.attemptsMade >= (job.opts.attempts ?? 1)) {
        await this.queues.deadLetter.add(DEAD_LETTER_QUEUE, {
          originalJobId: job.id,
          name: job.name,
          data: job.data,
          reason: error.message,
          failedAt: new Date().toISOString(),
        }, { removeOnComplete: false, removeOnFail: false });
      }
    });
  }

  private async handle(job: Job<DomainEvent>) {
    const event = job.data;
    const consumer = 'vaultly-domain-worker-v1';
    const done = await this.prisma.processedEvent.findUnique({
      where: { eventId_consumer: { eventId: event.id, consumer } },
    });
    if (done) return;

    switch (event.eventType) {
      case 'security.scan.requested':
        await this.security.runScan(String(event.payload.scanId ?? event.aggregateId));
        break;
      case 'security.breach.detected': {
        if (event.userId) {
          const scanId =
            typeof event.payload.scanId === 'string'
              ? event.payload.scanId
              : event.aggregateId;

          const compromisedCount =
            typeof event.payload.compromisedCount === 'number'
              ? event.payload.compromisedCount
              : Number(event.payload.compromisedCount ?? 0);

          await this.notifications.create(
            event.userId,
            'SECURITY_ALERT',
            'Compromised password detected',
            `${compromisedCount} password(s) appeared in breach data.`,
            { scanId },
          );
        }

        break;
      }
      case 'payment.succeeded':
        if (event.userId) {
          await this.notifications.create(event.userId, 'BILLING', 'Premium activated', 'Your Vaultly Premium subscription is active.');
        }
        break;
      case 'vault.item.updated':
        // Durable event is intentionally consumed even when no notification is needed.
        break;
      default:
        this.logger.debug(`No side effect registered for ${event.eventType}`);
    }

    await this.prisma.processedEvent.create({ data: { eventId: event.id, consumer } });
  }

  async onModuleDestroy() {
    await this.worker?.close();
    this.connection.disconnect();
  }
}
