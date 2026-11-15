import mongoose from 'mongoose';
import { buildApp } from './app.js';

const start = async () => {
    if (process.env.NODE_ENV === 'production' || process.env.VERCEL) {
        throw new Error('This unauthenticated server is for local development only and cannot be deployed.');
    }
    if (!process.env.MONGODB_URI) {
        throw new Error('MONGODB_URI is required.');
    }

    const app = buildApp();
    try {
        await mongoose.connect(process.env.MONGODB_URI, { dbName: 'studyalarm1_dev', serverSelectionTimeoutMS: 10000 });
        app.addHook('onClose', async () => { await mongoose.disconnect(); });
        await app.listen({ port: 3000, host: '127.0.0.1' });
    } catch (error) {
        app.log.error({ errorType: error instanceof Error ? error.name : 'UnknownError' }, 'Failed to connect to MongoDB or start the server.');
        await mongoose.disconnect();
        process.exit(1);
    }
};

start().catch((error: Error) => {
    console.error(error.message);
    process.exit(1);
});
