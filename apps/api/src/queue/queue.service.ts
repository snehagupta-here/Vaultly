import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import Redis from 'ioredis';
import { DEAD_LETTER_QUEUE, DOMAIN_EVENTS_QUEUE } from './queue.constants';
@Injectable()
export class QueueService implements OnModuleDestroy {
  private readonly connection: Redis;
  readonly domainEvents: Queue;
  readonly deadLetter: Queue;
  constructor(config: ConfigService) {
    this.connection=new Redis(config.get<string>('REDIS_URL','redis://localhost:6379'),{maxRetriesPerRequest:null});
    this.domainEvents=new Queue(DOMAIN_EVENTS_QUEUE,{connection:this.connection}); this.deadLetter=new Queue(DEAD_LETTER_QUEUE,{connection:this.connection});
  }
  addDomainEvent(event:{id:string;eventType:string;aggregateId:string;userId?:string|null;payload:unknown}) { return this.domainEvents.add(event.eventType,event,{jobId:event.id,attempts:5,backoff:{type:'exponential',delay:1000},removeOnComplete:500,removeOnFail:500}); }
  async counts(){const [domain,dlq]=await Promise.all([this.domainEvents.getJobCounts('waiting','active','delayed','failed','completed'),this.deadLetter.getJobCounts('waiting','active','failed','completed')]);return {domain,deadLetter:dlq};}
  listDeadLetters(){return this.deadLetter.getJobs(['waiting','failed','completed'],0,49,false);}
  async retryDeadLetter(jobId:string,userId:string){const job=await this.deadLetter.getJob(jobId);if(!job) return null;const original=job.data as {data?:{userId?:string|null};name?:string};if(original.data?.userId!==userId)return null;const data=original.data as any;await this.domainEvents.add(original.name??data.eventType,data,{jobId:`replay-${jobId}-${Date.now()}`,attempts:5,backoff:{type:'exponential',delay:1000}});await job.remove();return {replayed:true};}
  async onModuleDestroy(){await Promise.all([this.domainEvents.close(),this.deadLetter.close()]);this.connection.disconnect();}
}
