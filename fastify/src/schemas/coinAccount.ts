import mongoose, { Schema } from 'mongoose';
import { requiredRef } from './common.js';

// 앱의 CoinAccount 타입에는 id가 없으므로 응답에서 _id를 제거한다.
export const CoinAccount = mongoose.model(
    'CoinAccount',
    new Schema(
        {
            userId: requiredRef('User'),
            balance: { type: Number, required: true },
        },
        {
            versionKey: false,
            toJSON: {
                transform(_doc: unknown, ret: Record<string, unknown>) {
                    delete ret._id;
                    return ret;
                },
            },
        },
    ),
    'coin_account',
);
