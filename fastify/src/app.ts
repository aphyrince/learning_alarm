import Fastify from 'fastify';
import { errorHandlerPlugin } from './plugins/errorHandler.js';
import { alarmRoutes } from './routes/alarm.js';
import { coinRoutes } from './routes/coin.js';
import { noticeRoutes } from './routes/notice.js';
import { questionRoutes } from './routes/question.js';
import { userRoutes } from './routes/user.js';

export function buildApp() {
    // MongoDB 연결 제한 시간(10초)이 플러그인 제한 시간보다 먼저 끝나도록 한다.
    const app = Fastify({ logger: true, pluginTimeout: 15000 });

    app.register(errorHandlerPlugin);
    app.get('/health', async () => ({ status: 'ok' }));
    app.register(userRoutes);
    app.register(questionRoutes);
    app.register(noticeRoutes);
    app.register(alarmRoutes);
    app.register(coinRoutes);

    return app;
}
