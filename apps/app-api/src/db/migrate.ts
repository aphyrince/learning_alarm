import { migrate } from 'drizzle-orm/neon-serverless/migrator';
import { loadConfig } from '../config/env.js';
import { createDatabase } from './client.js';

const config = loadConfig();
const database = createDatabase(config);

try {
    await migrate(database.db, { migrationsFolder: './drizzle' });
} finally {
    await database.pool.end();
}
