import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisService } from '../redis/redis.service';

@Injectable()
export class HibpService {
  private readonly baseUrl: string;
  private readonly requestsPerSecond: number;

  constructor(private readonly config: ConfigService, private readonly redis: RedisService) {
    this.baseUrl = config.get<string>('HIBP_BASE_URL', 'https://api.pwnedpasswords.com');
    this.requestsPerSecond = Math.max(1, Number(config.get<string>('HIBP_REQUESTS_PER_SECOND', '5')) || 5);
  }

  async getRange(prefix: string): Promise<string> {
    const cacheKey = `hibp:range:${prefix}`;
    const cached = await this.redis.client.get(cacheKey);
    if (cached) return cached;

    const rate = await this.redis.consumeFixedWindow('rate:hibp:outbound', this.requestsPerSecond, 1_000);
    if (!rate.allowed) {
      const error = new ServiceUnavailableException('HIBP outbound rate limit reached');
      (error as ServiceUnavailableException & { retryAfterMs?: number }).retryAfterMs = rate.retryAfterMs;
      throw error;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_000);
    try {
      const response = await fetch(`${this.baseUrl}/range/${prefix}`, {
        headers: {
          'Add-Padding': 'true',
          'User-Agent': 'Vaultly-Password-Manager',
        },
        signal: controller.signal,
      });
      if (response.status === 429) {
        throw new ServiceUnavailableException(`HIBP returned 429; retry after ${response.headers.get('retry-after') ?? 'unknown'}`);
      }
      if (!response.ok) throw new ServiceUnavailableException(`HIBP returned ${response.status}`);
      const text = await response.text();
      await this.redis.client.set(cacheKey, text, 'EX', 24 * 60 * 60);
      return text;
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException(error instanceof Error ? error.message : 'HIBP request failed');
    } finally {
      clearTimeout(timeout);
    }
  }
}
