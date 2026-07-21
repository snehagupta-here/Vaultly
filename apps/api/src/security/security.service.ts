import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { OutboxService } from '../outbox/outbox.service';
import { CreateSecurityScanDto } from './dto/create-security-scan.dto';
import { CompleteSecurityScanDto } from './dto/complete-security-scan.dto';
import { HibpService } from './hibp.service';

@Injectable()
export class SecurityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly hibp: HibpService,
  ) {}

  async createScan(userId: string, dto: CreateSecurityScanDto) {
    const prefixes = [...new Set(dto.prefixes.map((prefix) => prefix.toUpperCase()))];
    return this.prisma.$transaction(async (tx) => {
      const scan = await tx.securityScan.create({
        data: {
          userId,
          requestedPrefixCount: prefixes.length,
          prefixes: { create: prefixes.map((prefix) => ({ prefix })) },
        },
        select: { id: true, status: true, requestedPrefixCount: true, requestedAt: true },
      });
      await this.outbox.enqueue({
        eventType: 'security.scan.requested',
        aggregateType: 'SecurityScan',
        aggregateId: scan.id,
        userId,
        payload: { scanId: scan.id, userId },
      }, tx);
      await tx.auditLog.create({
        data: { userId, action: 'security.scan.requested', entityType: 'SecurityScan', entityId: scan.id },
      });
      return scan;
    });
  }

  async getScan(userId: string, scanId: string) {
    const scan = await this.prisma.securityScan.findFirst({
      where: { id: scanId, userId },
      include: {
        prefixes: {
          select: { prefix: true, status: true, resultText: true, attempts: true, error: true },
          orderBy: { prefix: 'asc' },
        },
      },
    });
    if (!scan) throw new NotFoundException('Security scan not found');
    return scan;
  }

  listScans(userId: string) {
    return this.prisma.securityScan.findMany({
      where: { userId }, orderBy: { requestedAt: 'desc' }, take: 20,
      select: {
        id: true, status: true, requestedPrefixCount: true, completedPrefixCount: true,
        weakCount: true, reusedCount: true, oldCount: true, compromisedCount: true, score: true,
        requestedAt: true, completedAt: true, failureReason: true,
      },
    });
  }

  async completeScan(userId: string, scanId: string, dto: CompleteSecurityScanDto) {
    const scan = await this.prisma.securityScan.findFirst({ where: { id: scanId, userId } });
    if (!scan) throw new NotFoundException('Security scan not found');
    if (scan.status !== 'FETCH_COMPLETE' && scan.status !== 'COMPLETED') {
      throw new BadRequestException('Security range lookup is not complete');
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.securityScan.update({
        where: { id: scanId },
        data: {
          status: 'COMPLETED', ...dto, compromisedItemIds: dto.compromisedItemIds,
          completedAt: new Date(),
        },
      });
      await tx.auditLog.create({
        data: { userId, action: 'security.scan.completed', entityType: 'SecurityScan', entityId: scanId, metadata: { score: dto.score, compromisedCount: dto.compromisedCount } },
      });
      await this.outbox.enqueue({
        eventType: dto.compromisedCount > 0 ? 'security.breach.detected' : 'security.scan.completed',
        aggregateType: 'SecurityScan', aggregateId: scanId, userId,
        payload: { scanId, userId, score: dto.score, compromisedCount: dto.compromisedCount },
      }, tx);
      return updated;
    });
  }

  async overview(userId: string) {
    const latest = await this.prisma.securityScan.findFirst({
      where: { userId, status: 'COMPLETED' }, orderBy: { completedAt: 'desc' },
      select: { id: true, score: true, weakCount: true, reusedCount: true, oldCount: true, compromisedCount: true, completedAt: true },
    });
    return latest ?? { score: null, weakCount: 0, reusedCount: 0, oldCount: 0, compromisedCount: 0, completedAt: null };
  }

  async runScan(scanId: string) {
    const scan = await this.prisma.securityScan.findUnique({ where: { id: scanId }, include: { prefixes: true } });
    if (!scan) throw new NotFoundException('Security scan not found');
    if (scan.status === 'FETCH_COMPLETE' || scan.status === 'COMPLETED') return;

    await this.prisma.securityScan.update({
      where: { id: scanId }, data: { status: 'RUNNING', startedAt: scan.startedAt ?? new Date(), failureReason: null },
    });

    try {
      for (const prefix of scan.prefixes) {
        if (prefix.status === 'COMPLETE') continue;
        const resultText = await this.hibp.getRange(prefix.prefix);
        await this.prisma.$transaction([
          this.prisma.securityScanPrefix.update({
            where: { id: prefix.id },
            data: { status: 'COMPLETE', resultText, attempts: { increment: 1 }, error: null },
          }),
          this.prisma.securityScan.update({
            where: { id: scanId }, data: { completedPrefixCount: { increment: 1 } },
          }),
        ]);
      }
      await this.prisma.securityScan.update({
        where: { id: scanId }, data: { status: 'FETCH_COMPLETE', fetchedAt: new Date() },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Security scan failed';
      await this.prisma.securityScan.update({
        where: { id: scanId }, data: { status: 'QUEUED', failureReason: message },
      });
      throw error;
    }
  }
}
