import { buildApp } from './app.js';
import { loadConfig } from './config/env.js';
import { createDatabase } from './db/client.js';

async function start() {
    const config = loadConfig();
    const database = createDatabase(config);
    const app = buildApp({
        logLevel: config.LOG_LEVEL,
        databaseCheck: database.checkConnection,
    });
    app.addHook('onClose', async () => {
        await database.pool.end();
    });

    try {
        await database.checkConnection();
        await app.listen({ host: config.HOST, port: config.PORT });
    } catch (error) {
        app.log.error(
            { errorType: error instanceof Error ? error.name : 'UnknownError' },
            'Failed to connect to PostgreSQL or start App API.',
        );
        await app.close();
        process.exitCode = 1;
    }
}

start().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Unknown startup error';
    console.error(message);
    process.exitCode = 1;
});
