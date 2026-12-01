import { buildApp } from './app.js';
import { loadConfig } from './config/env.js';
import { createDatabase } from './db/client.js';
import { createAuthRepository } from './modules/auth/repository.js';
import { createAuthService } from './modules/auth/service.js';
import { createUserRepository } from './modules/users/repository.js';
import { createUserService } from './modules/users/service.js';
import { createAlarmRepository } from './modules/alarms/repository.js';
import { createAlarmService } from './modules/alarms/service.js';
import { createQuestionRepository } from './modules/questions/repository.js';
import { createQuestionService } from './modules/questions/service.js';
import { createCoinRepository } from './modules/coins/repository.js';
import { createCoinService } from './modules/coins/service.js';

async function start() {
    const config = loadConfig();
    const database = createDatabase(config);
    const authRepository = createAuthRepository(database.db);
    const userRepository = createUserRepository(database.db);
    const alarmRepository = createAlarmRepository(database.db);
    const questionRepository = createQuestionRepository(database.db);
    const coinRepository = createCoinRepository(database.db);
    const app = buildApp({
        logLevel: config.LOG_LEVEL,
        databaseCheck: database.checkConnection,
        authService: createAuthService(authRepository),
        userService: createUserService(userRepository),
        alarmService: createAlarmService(alarmRepository),
        questionService: createQuestionService(
            questionRepository,
            undefined,
            config.QUESTION_CORRECT_REWARD_COINS,
        ),
        coinService: createCoinService(coinRepository, config.ALARM_PENALTY_COINS),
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
