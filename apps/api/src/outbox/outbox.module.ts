import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { OutboxCoreModule } from './outbox-core.module';
import { OutboxPublisher } from './outbox.publisher';
@Module({ imports:[ScheduleModule.forRoot(),OutboxCoreModule], providers:[OutboxPublisher], exports:[OutboxCoreModule] })
export class OutboxModule {}
