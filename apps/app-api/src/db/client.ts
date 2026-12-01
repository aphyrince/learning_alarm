import { Pool } from '@neondatabase/serverless';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/neon-serverless';
import type { AppConfig } from '../config/env.js';
import * as schema from './schema/index.js';

export function createDatabase(
    config: Pick<
        AppConfig,
        | 'DATABASE_URL'
        | 'DATABASE_MAX_CONNECTIONS'
        | 'DATABASE_IDLE_TIMEOUT_MS'
        | 'DATABASE_CONNECT_TIMEOUT_MS'
    >,
) {
    const pool = new Pool({
        connectionString: config.DATABASE_URL,
        max: config.DATABASE_MAX_CONNECTIONS,
        idleTimeoutMillis: config.DATABASE_IDLE_TIMEOUT_MS,
        connectionTimeoutMillis: config.DATABASE_CONNECT_TIMEOUT_MS,
    });
    const db = drizzle({ client: pool, schema });

    return {
        db,
        pool,
        checkConnection: async () => {
            await db.execute(sql`select 1`);
        },
    };
}

export type AppDatabase = ReturnType<typeof createDatabase>['db'];
