import { Module } from '@nestjs/common';
import { OutboxCoreModule } from '../outbox/outbox-core.module';
import { CreditsController } from './credits.controller';
import { CreditsService } from './credits.service';
@Module({ imports: [OutboxCoreModule], controllers: [CreditsController], providers: [CreditsService] })
export class CreditsModule {}
