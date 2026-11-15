import fp from 'fastify-plugin';
import mongoose from 'mongoose';

interface DatabaseOptions {
    uri: string;
}

export const databasePlugin = fp<DatabaseOptions>(async (app, { uri }) => {
    try {
        // URI에 DB 이름이 있어도 개발용 DB를 명시적으로 사용한다.
        await mongoose.connect(uri, {
            dbName: 'studyalarm1_dev',
            serverSelectionTimeoutMS: 10000,
        });
    } catch (error) {
        // 연결 실패 시 남은 연결 자원을 정리하고 서버 시작을 중단한다.
        await mongoose.disconnect();
        throw error;
    }

    // Fastify가 닫힐 때 Mongoose 연결도 함께 종료한다.
    app.addHook('onClose', async () => {
        await mongoose.disconnect();
    });
});
