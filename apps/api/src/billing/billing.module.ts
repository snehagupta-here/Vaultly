import { Module } from '@nestjs/common';
import { OutboxCoreModule } from '../outbox/outbox-core.module';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { PaymentProviderService } from './payment-provider.service';
@Module({ imports: [OutboxCoreModule], controllers: [BillingController], providers: [BillingService, PaymentProviderService], exports: [BillingService] })
export class BillingModule {}
