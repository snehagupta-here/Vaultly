import { Module } from '@nestjs/common';
import { OutboxCoreModule } from '../outbox/outbox-core.module';
import { HibpService } from './hibp.service';
import { SecurityController } from './security.controller';
import { SecurityService } from './security.service';

@Module({ imports: [OutboxCoreModule], controllers: [SecurityController], providers: [SecurityService, HibpService], exports: [SecurityService] })
export class SecurityModule {}
