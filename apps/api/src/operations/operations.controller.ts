import { Controller, Get, NotFoundException, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { QueueService } from '../queue/queue.service';
@ApiTags('operations') @ApiBearerAuth() @UseGuards(JwtAuthGuard) @Controller('operations')
export class OperationsController {
  constructor(private readonly prisma:PrismaService,private readonly queues:QueueService){}
  @Get('status') async status(@CurrentUser() user:AuthenticatedUser){const [queues,outbox]=await Promise.all([this.queues.counts(),this.prisma.outboxEvent.groupBy({by:['status'],where:{userId:user.userId},_count:{_all:true}})]);return {queues,outbox};}
  @Get('dead-letter') async deadLetter(@CurrentUser() user:AuthenticatedUser){const jobs=await this.queues.listDeadLetters();return jobs.filter((job)=>job.data?.data?.userId===user.userId).map((job)=>({id:job.id,name:job.name,reason:job.data?.reason,failedAt:job.data?.failedAt,data:job.data?.data}));}
  @Post('dead-letter/:id/retry') async retry(@CurrentUser() user:AuthenticatedUser,@Param('id')id:string){const result=await this.queues.retryDeadLetter(id,user.userId);if(!result)throw new NotFoundException('Dead-letter job not found');return result;}
}
