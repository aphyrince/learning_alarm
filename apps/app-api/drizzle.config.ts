import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';
import { z } from 'zod';

const databaseUrl = z
    .string()
    .url()
    .refine(
        (value) => value.startsWith('postgres://') || value.startsWith('postgresql://'),
    )
    .safeParse(process.env.DATABASE_URL);

if (!databaseUrl.success) {
    throw new Error('DATABASE_URL must be a valid PostgreSQL connection URL.');
}

export default defineConfig({
    schema: './src/db/schema/index.ts',
    out: './drizzle',
    dialect: 'postgresql',
    dbCredentials: { url: databaseUrl.data },
    strict: true,
    verbose: true,
});
