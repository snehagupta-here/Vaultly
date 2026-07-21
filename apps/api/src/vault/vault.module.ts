import { Module } from '@nestjs/common';
import { OutboxCoreModule } from '../outbox/outbox-core.module';
import { VaultController } from './vault.controller';
import { VaultService } from './vault.service';
@Module({ imports: [OutboxCoreModule], controllers: [VaultController], providers: [VaultService] })
export class VaultModule {}
