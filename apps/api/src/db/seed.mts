/**
 * Membuat akun admin dan kurir awal untuk development.
 * Aman dijalankan berulang: akun yang emailnya sudah ada dilewati.
 */
import type { Role } from '@gps/shared';
import { hashPassword } from '../auth/password.js';
import { createDatabase } from './client.js';
import { users } from './schema.js';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL belum diisi');

const accounts: { name: string; email?: string; password?: string; role: Role }[] = [
  {
    name: 'Admin',
    email: process.env.SEED_ADMIN_EMAIL,
    password: process.env.SEED_ADMIN_PASSWORD,
    role: 'admin',
  },
  {
    name: 'Kurir Demo',
    email: process.env.SEED_COURIER_EMAIL,
    password: process.env.SEED_COURIER_PASSWORD,
    role: 'courier',
  },
];

const { db, pool } = createDatabase(url);
try {
  for (const acc of accounts) {
    if (!acc.email || !acc.password) {
      console.log(`Lewati ${acc.role}: email/password seed belum diisi.`);
      continue;
    }
    const inserted = await db
      .insert(users)
      .values({
        name: acc.name,
        email: acc.email.toLowerCase(),
        passwordHash: await hashPassword(acc.password),
        role: acc.role,
      })
      .onConflictDoNothing({ target: users.email })
      .returning({ id: users.id });
    console.log(inserted.length ? `Dibuat ${acc.role}: ${acc.email}` : `Sudah ada: ${acc.email}`);
  }
} finally {
  await pool.end();
}
