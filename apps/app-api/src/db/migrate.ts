import { migrate as migrateNeon } from 'drizzle-orm/neon-serverless/migrator';
import { migrate as migratePostgres } from 'drizzle-orm/node-postgres/migrator';
import { loadConfig } from '../config/env.js';
import { createDatabase } from './client.js';

const config = loadConfig();
const database = createDatabase(config);

try {
    if (database.driver === 'postgres') {
        await migratePostgres(database.db, { migrationsFolder: './drizzle' });
    } else {
        await migrateNeon(database.db, { migrationsFolder: './drizzle' });
    }
} finally {
    await database.pool.end();
}
