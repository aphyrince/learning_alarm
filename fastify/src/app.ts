import rateLimit from '@fastify/rate-limit';
import Fastify from 'fastify';
import { requireAuth } from './plugins/authenticate.js';
import { errorHandlerPlugin } from './plugins/errorHandler.js';
import { alarmRoutes } from './routes/alarm.js';
import { authRoutes } from './routes/auth.js';
import { coinRoutes } from './routes/coin.js';
import { noticeRoutes } from './routes/notice.js';
import { questionRoutes } from './routes/question.js';
import { userRoutes } from './routes/user.js';

export function buildApp() {
    // MongoDB 연결 제한 시간(10초)이 플러그인 제한 시간보다 먼저 끝나도록 한다.
    const app = Fastify({ logger: true, pluginTimeout: 15000 });

    app.register(errorHandlerPlugin);
    app.get('/health', async () => ({ status: 'ok' }));
    // 로그인과 가입은 라우트별 설정(config.rateLimit)으로 요청 횟수를 제한한다.
    app.register(rateLimit, { global: false });
    app.register(authRoutes);

    // 아래 라우트는 로그인한 사용자만 사용할 수 있다.
    app.register(async (protectedApp) => {
        requireAuth(protectedApp);
        protectedApp.register(userRoutes);
        protectedApp.register(questionRoutes);
        protectedApp.register(noticeRoutes);
        protectedApp.register(alarmRoutes);
        protectedApp.register(coinRoutes);
    });

    return app;
}
