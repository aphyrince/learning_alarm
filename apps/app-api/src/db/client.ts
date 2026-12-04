import { Pool } from '@neondatabase/serverless';
import { Pool as PostgresPool } from 'pg';
import { sql } from 'drizzle-orm';
import { drizzle as neonDrizzle } from 'drizzle-orm/neon-serverless';
import { drizzle as postgresDrizzle } from 'drizzle-orm/node-postgres';
import type { AppConfig } from '../config/env.js';
import * as schema from './schema/index.js';

function isLoopbackDatabaseUrl(databaseUrl: string): boolean {
    const hostname = new URL(databaseUrl).hostname.replace(/^\[|\]$/g, '');
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
}

export function createDatabase(
    config: Pick<
        AppConfig,
        | 'DATABASE_URL'
        | 'DATABASE_MAX_CONNECTIONS'
        | 'DATABASE_IDLE_TIMEOUT_MS'
        | 'DATABASE_CONNECT_TIMEOUT_MS'
    >,
) {
    const poolOptions = {
        connectionString: config.DATABASE_URL,
        max: config.DATABASE_MAX_CONNECTIONS,
        idleTimeoutMillis: config.DATABASE_IDLE_TIMEOUT_MS,
        connectionTimeoutMillis: config.DATABASE_CONNECT_TIMEOUT_MS,
    };

    if (isLoopbackDatabaseUrl(config.DATABASE_URL)) {
        const pool = new PostgresPool(poolOptions);
        const db = postgresDrizzle({ client: pool, schema });

        return {
            driver: 'postgres' as const,
            db,
            pool,
            checkConnection: async () => {
                await db.execute(sql`select 1`);
            },
        };
    }

    const pool = new Pool(poolOptions);
    const db = neonDrizzle({ client: pool, schema });

    return {
        driver: 'neon' as const,
        db,
        pool,
        checkConnection: async () => {
            await db.execute(sql`select 1`);
        },
    };
}

export type AppDatabase = ReturnType<typeof createDatabase>['db'];
