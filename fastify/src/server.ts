import { buildApp } from './app.js';
import { databasePlugin } from './plugins/database.js';

const start = async () => {
    // 서버리스 진입점과 공유 요청 제한이 준비되기 전에는 배포 환경 실행을 차단한다.
    if (process.env.NODE_ENV === 'production' || process.env.VERCEL) {
        throw new Error('This server is for local development only and cannot be deployed yet.');
    }
    if (!process.env.MONGODB_URI) {
        throw new Error('MONGODB_URI is required.');
    }

    const app = buildApp();
    app.register(databasePlugin, { uri: process.env.MONGODB_URI });
    try {
        // 플러그인 초기화와 DB 연결이 완료된 후 로컬에서만 요청을 받는다.
        await app.listen({ port: 3000, host: '0.0.0.0' });
    } catch (error) {
        // 연결 오류에 포함될 수 있는 접속 정보를 로그에 남기지 않는다.
        app.log.error(
            { errorType: error instanceof Error ? error.name : 'UnknownError' },
            'Failed to connect to MongoDB or start the server.',
        );
        await app.close();
        process.exit(1);
    }
};

start().catch((error: Error) => {
    console.error(error.message);
    process.exit(1);
});
