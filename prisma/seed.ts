import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import * as bcrypt from 'bcrypt';

const connectionString = process.env.DATABASE_URL || '';
const isAccelerate =
  connectionString.startsWith('prisma://') ||
  connectionString.startsWith('prisma+postgres://');

let prisma: PrismaClient;

if (isAccelerate) {
  prisma = new PrismaClient({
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
    connectionTimeoutMillis: 10000,
  });
  const adapter = new PrismaPg(pool);
  prisma = new PrismaClient({ adapter });
}

async function main() {
  const adminEmail = 'admin@foodcore.com';
  const existingAdmin = await prisma.user.findUnique({
    where: { email: adminEmail },
  });

  if (!existingAdmin) {
    const hashedPassword = await bcrypt.hash('Admin123!', 10);
    await prisma.user.create({
      data: {
        email: adminEmail,
        password: hashedPassword,
        firstName: 'Admin',
        lastName: 'FoodCore',
        role: 'ADMIN',
      },
    });
    console.log(`Usuario semilla creado: ${adminEmail} / password123`);
  } else {
    console.log(`El usuario ${adminEmail} ya existe.`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
