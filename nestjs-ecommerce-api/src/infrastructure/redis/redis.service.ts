import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  readonly refreshTokenPrefix = 'refresh_token';
  readonly refreshSessionsPrefix = 'refresh_sessions';
  readonly blacklistPrefix = 'blacklist';
  private readonly client: Redis;

  constructor() {
    this.client = new Redis({
      host: process.env.REDIS_HOST ?? 'redis',
      port: Number(process.env.REDIS_PORT ?? '6379'),
      password: process.env.REDIS_PASSWORD || undefined,
      lazyConnect: true,
    });
  }

  async onModuleInit(): Promise<void> {
    await this.client.connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.quit();
  }

  getClient(): Redis {
    return this.client;
  }

  refreshKey(userId: string, tokenId: string): string {
    return `${this.refreshTokenPrefix}:${userId}:${tokenId}`;
  }

  refreshSessionIndex(userId: string): string {
    return `${this.refreshSessionsPrefix}:${userId}`;
  }

  blacklistKey(jti: string): string {
    return `${this.blacklistPrefix}:${jti}`;
  }
}
