import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
@ApiTags('health') @Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService, private readonly redis: RedisService) {}
  @Get() async check() {
    const started=Date.now();
    await Promise.all([this.prisma.$queryRaw`SELECT 1`,this.redis.client.ping()]);
    return { status:'ok',service:'vaultly-api',dependencies:{postgres:'ok',redis:'ok'},latencyMs:Date.now()-started,timestamp:new Date().toISOString() };
  }
}
