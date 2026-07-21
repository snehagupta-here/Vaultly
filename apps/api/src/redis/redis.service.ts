import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleDestroy {
  readonly client: Redis;

  constructor(config: ConfigService) {
    this.client = new Redis(config.get<string>('REDIS_URL', 'redis://localhost:6379'), {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
    });
  }

  async consumeFixedWindow(key: string, limit: number, windowMs: number) {
    const result = await this.client.eval(
      `local current = redis.call('INCR', KEYS[1])
       if current == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
       local ttl = redis.call('PTTL', KEYS[1])
       return {current, ttl}`,
      1,
      key,
      String(windowMs),
    ) as [number, number];
    return { allowed: Number(result[0]) <= limit, used: Number(result[0]), retryAfterMs: Math.max(0, Number(result[1])) };
  }

  onModuleDestroy() {
    this.client.disconnect();
  }
}
