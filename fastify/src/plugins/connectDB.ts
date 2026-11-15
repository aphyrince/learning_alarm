import mongoose from 'mongoose';

interface MongooseCache {
    conn: typeof mongoose | null;
    promise: Promise<typeof mongoose> | null;
}

declare global {
    var mongooseCache: MongooseCache | undefined;
}

// globalThis에 저장해 모듈이 다시 로드되어도 같은 연결을 재사용한다.
const cached = (globalThis.mongooseCache ??= { conn: null, promise: null });

export async function connectDB(uri: string) {
    if (cached.conn) {
        return cached.conn;
    }

    // 동시에 호출되어도 연결 시도는 한 번만 한다.
    cached.promise ??= mongoose.connect(uri, {
        dbName: 'studyalarm1_dev',
        serverSelectionTimeoutMS: 10000,
        bufferCommands: false,
    });

    try {
        cached.conn = await cached.promise;
        return cached.conn;
    } catch (error) {
        // 실패한 Promise를 남기면 이후 재시도도 계속 실패한다.
        cached.promise = null;
        throw error;
    }
}

export async function disconnectDB() {
    // 닫힌 연결이 재사용되지 않도록 캐시를 초기화한다.
    cached.conn = null;
    cached.promise = null;
    await mongoose.disconnect();
}
