import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    const connectionString = process.env.DATABASE_URL || '';
    const isAccelerate =
      connectionString.startsWith('prisma://') ||
      connectionString.startsWith('prisma+postgres://');

    if (isAccelerate) {
      super({
        accelerateUrl: connectionString,
      } as any);
    } else {
      const isLocal =
        !connectionString ||
        connectionString.includes('localhost') ||
        connectionString.includes('127.0.0.1');

      const pool = new Pool({
        connectionString,
        ssl: isLocal ? false : { rejectUnauthorized: false },
      });
      const adapter = new PrismaPg(pool);
      super({ adapter });
    }
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
