import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { OutboxService } from '../outbox/outbox.service';
import { CreateVaultItemDto } from './dto/create-vault-item.dto';
import { ImportVaultItemsDto } from './dto/import-vault-items.dto';
import { InitializeVaultDto } from './dto/initialize-vault.dto';
import { UpdateVaultItemDto } from './dto/update-vault-item.dto';
import { UpdateVaultKeyDto } from './dto/update-vault-key.dto';

@Injectable()
export class VaultService {
  constructor(private readonly prisma: PrismaService, private readonly outbox: OutboxService) {}

  async initialize(userId: string, dto: InitializeVaultDto) {
    const existing = await this.prisma.vault.findUnique({ where: { userId } });
    if (existing) throw new ConflictException('Vault is already initialized');
    return this.prisma.$transaction(async (tx) => {
      const vault = await tx.vault.create({ data: { userId, ...dto } });
      await tx.auditLog.create({ data: { userId, action: 'vault.created', entityType: 'Vault', entityId: vault.id } });
      await this.outbox.enqueue({ eventType: 'vault.created', aggregateType: 'Vault', aggregateId: vault.id, userId, payload: { vaultId: vault.id, userId } }, tx);
      return vault;
    });
  }

  async getVault(userId: string) {
    const vault = await this.prisma.vault.findUnique({
      where: { userId },
      select: { id: true, encryptedVaultKey: true, vaultKeyIv: true, kdfSalt: true, kdfIterations: true, createdAt: true, updatedAt: true },
    });
    if (!vault) throw new NotFoundException('Vault is not initialized');
    return vault;
  }

  async updateVaultKey(userId: string, dto: UpdateVaultKeyDto) {
    const vault = await this.requireVault(userId);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.vault.update({ where: { id: vault.id }, data: dto });
      await tx.auditLog.create({ data: { userId, action: 'vault.master_password.changed', entityType: 'Vault', entityId: vault.id } });
      return updated;
    });
  }

  async listItems(userId: string, includeDeleted = false) {
    const vault = await this.requireVault(userId);
    return this.prisma.vaultItem.findMany({
      where: { vaultId: vault.id, ...(includeDeleted ? {} : { deletedAt: null }) },
      select: { id: true, encryptedPayload: true, iv: true, version: true, deletedAt: true, createdAt: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async listItemVersions(userId: string, itemId: string) {
    const item = await this.requireItem(userId, itemId);
    return this.prisma.vaultItemVersion.findMany({
      where: { vaultItemId: item.id },
      select: { id: true, encryptedPayload: true, iv: true, version: true, createdAt: true },
      orderBy: { version: 'desc' },
    });
  }

  async createItem(userId: string, dto: CreateVaultItemDto) {
    const vault = await this.requireVault(userId);
    return this.prisma.$transaction(async (tx) => {
      const item = await tx.vaultItem.create({ data: { vaultId: vault.id, ...dto } });
      await tx.vaultItemVersion.create({ data: { vaultItemId: item.id, encryptedPayload: item.encryptedPayload, iv: item.iv, version: item.version } });
      await tx.auditLog.create({ data: { userId, action: 'vault.item.created', entityType: 'VaultItem', entityId: item.id } });
      await this.outbox.enqueue({ eventType: 'vault.item.created', aggregateType: 'VaultItem', aggregateId: item.id, userId, payload: { itemId: item.id, userId } }, tx);
      return item;
    });
  }

  async importItems(userId: string, dto: ImportVaultItemsDto) {
    const vault = await this.requireVault(userId);
    return this.prisma.$transaction(async (tx) => {
      let imported = 0;
      for (const input of dto.items) {
        const item = await tx.vaultItem.create({ data: { vaultId: vault.id, encryptedPayload: input.encryptedPayload, iv: input.iv, version: input.version ?? 1 } });
        await tx.vaultItemVersion.create({ data: { vaultItemId: item.id, encryptedPayload: item.encryptedPayload, iv: item.iv, version: item.version } });
        imported += 1;
      }
      await tx.auditLog.create({ data: { userId, action: 'vault.items.imported', entityType: 'Vault', entityId: vault.id, metadata: { imported } } });
      return { imported };
    }, { timeout: 30_000 });
  }

  async updateItem(userId: string, itemId: string, dto: UpdateVaultItemDto) {
    const vault = await this.requireVault(userId);
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.vaultItem.findFirst({ where: { id: itemId, vaultId: vault.id, deletedAt: null } });
      if (!current) throw new NotFoundException('Vault item not found');
      const updated = await tx.vaultItem.updateMany({
        where: { id: itemId, vaultId: vault.id, version: dto.expectedVersion, deletedAt: null },
        data: { encryptedPayload: dto.encryptedPayload, iv: dto.iv, version: { increment: 1 } },
      });
      if (updated.count !== 1) throw new ConflictException('Vault item changed in another session');
      const item = await tx.vaultItem.findUniqueOrThrow({ where: { id: itemId } });
      await tx.vaultItemVersion.create({ data: { vaultItemId: item.id, encryptedPayload: item.encryptedPayload, iv: item.iv, version: item.version } });
      await tx.auditLog.create({ data: { userId, action: 'vault.item.updated', entityType: 'VaultItem', entityId: item.id, metadata: { previousVersion: dto.expectedVersion } } });
      await this.outbox.enqueue({ eventType: 'vault.item.updated', aggregateType: 'VaultItem', aggregateId: item.id, userId, payload: { itemId: item.id, userId, version: item.version } }, tx);
      return item;
    });
  }

  async softDeleteItem(userId: string, itemId: string) {
    const vault = await this.requireVault(userId);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.vaultItem.updateMany({ where: { id: itemId, vaultId: vault.id, deletedAt: null }, data: { deletedAt: new Date() } });
      if (!updated.count) throw new NotFoundException('Vault item not found');
      await tx.auditLog.create({ data: { userId, action: 'vault.item.deleted', entityType: 'VaultItem', entityId: itemId } });
      await this.outbox.enqueue({ eventType: 'vault.item.deleted', aggregateType: 'VaultItem', aggregateId: itemId, userId, payload: { itemId, userId } }, tx);
    });
  }

  async restoreItem(userId: string, itemId: string) {
    const vault = await this.requireVault(userId);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.vaultItem.updateMany({ where: { id: itemId, vaultId: vault.id, deletedAt: { not: null } }, data: { deletedAt: null } });
      if (!updated.count) throw new NotFoundException('Deleted vault item not found');
      await tx.auditLog.create({ data: { userId, action: 'vault.item.restored', entityType: 'VaultItem', entityId: itemId } });
    });
  }

  async permanentlyDelete(userId: string, itemId: string) {
    const vault = await this.requireVault(userId);
    const deleted = await this.prisma.vaultItem.deleteMany({ where: { id: itemId, vaultId: vault.id, deletedAt: { not: null } } });
    if (!deleted.count) throw new NotFoundException('Deleted vault item not found');
    await this.prisma.auditLog.create({ data: { userId, action: 'vault.item.purged', entityType: 'VaultItem', entityId: itemId } });
  }

  private async requireVault(userId: string) {
    const vault = await this.prisma.vault.findUnique({ where: { userId }, select: { id: true } });
    if (!vault) throw new NotFoundException('Vault is not initialized');
    return vault;
  }

  private async requireItem(userId: string, itemId: string) {
    const vault = await this.requireVault(userId);
    const item = await this.prisma.vaultItem.findFirst({ where: { id: itemId, vaultId: vault.id }, select: { id: true } });
    if (!item) throw new NotFoundException('Vault item not found');
    return item;
  }
}
