/**
 * `npm run db:setup` — applies the schema and seeds the first admin.
 * Safe to run any number of times (everything is idempotent).
 */
/* eslint-disable no-console -- CLI script: console output is the user interface */
import { z } from 'zod';

import { loadDatabaseConfig } from '../../config/env.js';
import { createLogger } from '../../core/logger.js';
import { UsersRepository } from '../../modules/users/users.repository.js';
import { BcryptPasswordHasher } from '../../security/passwordHasher.js';
import { passwordSchema } from '../../security/passwordPolicy.js';
import { createPool, Database } from '../database.js';
import { applySchema } from '../schema.js';
import { seedAdmin } from '../seeds/adminSeeder.js';

const adminEnvSchema = z.object({
  ADMIN_EMAIL: z.email(),
  ADMIN_PASSWORD: passwordSchema,
  ADMIN_DISPLAY_NAME: z.string().trim().min(1).max(100).default('CLOUDEX Admin'),
});

async function main() {
  const databaseConfig = loadDatabaseConfig();
  const adminEnv = adminEnvSchema.safeParse(process.env);
  if (!adminEnv.success) {
    const problems = adminEnv.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid admin seed configuration in .env:\n${problems.join('\n')}`);
  }

  const logger = createLogger({ level: 'warn', pretty: false });
  const database = new Database(createPool(databaseConfig, logger));

  try {
    console.log('• Applying schema …');
    await applySchema(database);
    console.log('  ✓ schema is up to date');

    console.log('• Seeding admin …');
    const result = await seedAdmin(
      {
        usersRepository: new UsersRepository({ database }),
        passwordHasher: new BcryptPasswordHasher(),
      },
      {
        email: adminEnv.data.ADMIN_EMAIL,
        password: adminEnv.data.ADMIN_PASSWORD,
        displayName: adminEnv.data.ADMIN_DISPLAY_NAME,
      },
    );
    console.log(
      result.created
        ? `  ✓ created admin ${result.email}`
        : `  ✓ ${result.email} already exists (role: ${result.role}) — left unchanged`,
    );
  } finally {
    await database.close();
  }
}

main().catch((err) => {
  console.error(`✗ Database setup failed: ${err.message}`);
  process.exitCode = 1;
});
