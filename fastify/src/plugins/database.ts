import fp from 'fastify-plugin';
import { connectDB, disconnectDB } from './connectDB.js';

interface DatabaseOptions {
    uri: string;
}

export const databasePlugin = fp<DatabaseOptions>(async (app, { uri }) => {
    try {
        // 캐시된 연결을 재사용하며, 없으면 새로 연결한다.
        await connectDB(uri);
    } catch (error) {
        // 연결 실패 시 남은 연결 자원을 정리하고 서버 시작을 중단한다.
        await disconnectDB();
        throw error;
    }

    // Fastify가 닫힐 때 Mongoose 연결도 함께 종료한다.
    app.addHook('onClose', async () => {
        await disconnectDB();
    });
});
