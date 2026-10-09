import 'dotenv/config';
import { PrismaClient, Role } from '@prisma/client';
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
  const email = 'smartfood@gmail.com';
  const rawPassword = 'Admin1234!';
  const hashedPassword = await bcrypt.hash(rawPassword, 10);

  const existing = await prisma.user.findUnique({
    where: { email },
  });

  if (existing) {
    const updated = await prisma.user.update({
      where: { email },
      data: {
        password: hashedPassword,
        role: Role.ADMIN,
        firstName: 'SmartFood',
        lastName: 'Admin',
      },
    });
    console.log(`[SUCCESS] Usuario actualizado: ${updated.email} (Rol: ${updated.role})`);
  } else {
    const created = await prisma.user.create({
      data: {
        email,
        password: hashedPassword,
        firstName: 'SmartFood',
        lastName: 'Admin',
        role: Role.ADMIN,
      },
    });
    console.log(`[SUCCESS] Usuario creado: ${created.email} (Rol: ${created.role})`);
  }

  const allUsers = await prisma.user.findMany({
    select: { id: true, email: true, role: true, firstName: true, lastName: true },
  });
  console.log('[INFO] Lista de usuarios actual en DB:', JSON.stringify(allUsers, null, 2));
}

main()
  .catch((err) => {
    console.error('[ERROR]:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
