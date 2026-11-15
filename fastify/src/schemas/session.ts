import mongoose, { Schema } from 'mongoose';
import { createdAt, requiredDate, requiredRef, requiredString } from './common.js';

export const Session = mongoose.model(
    'Session',
    new Schema(
        {
            userId: requiredRef('User'),
            tokenHash: { ...requiredString, unique: true },
            // 만료 시각이 지나면 MongoDB가 세션을 자동으로 삭제한다.
            expiresAt: { ...requiredDate, index: { expires: 0 } },
            createdAt,
        },
        { versionKey: false },
    ),
    'session',
);
