import mongoose, { Schema } from 'mongoose';
import { requiredRef } from './common.js';

const paymentSchema = new Schema(
    {
        _id: { type: Schema.Types.ObjectId, default: () => new mongoose.Types.ObjectId() },
        productId: { type: String, required: true },
        amount: { type: Number, required: true },
        status: { type: String, required: true },
        transactionId: { type: String, required: true },
    },
    { _id: true },
);

const entrySchema = new Schema(
    {
        requestId: { type: String, required: true },
        amount: { type: Number, required: true },
        type: { type: String, required: true, enum: ['충전', '사용'] },
        description: { type: String, required: true },
        balanceAfter: { type: Number, required: true },
        createdAt: { type: Date, required: true },
        payment: { type: paymentSchema, required: false },
    },
    { _id: true },
);

// 앱의 CoinAccount 타입에는 id가 없으므로 응답에서 _id를 제거한다.
export const CoinAccount = mongoose.model(
    'CoinAccount',
    new Schema(
        {
            userId: { ...requiredRef('User'), unique: true },
            balance: { type: Number, required: true },
            deleting: { type: Boolean, default: false },
            entries: { type: [entrySchema], default: [] },
        },
        {
            versionKey: false,
            toJSON: {
                transform(_doc: unknown, ret: Record<string, unknown>) {
                    delete ret._id;
                    delete ret.deleting;
                    delete ret.entries;
                    return ret;
                },
            },
        },
    ),
    'coin_account',
);
