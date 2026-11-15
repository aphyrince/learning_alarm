import mongoose, { Schema } from 'mongoose';
import { createdAt, options, requiredString } from './common.js';

export const Payment = mongoose.model(
    'Payment',
    new Schema(
        {
            userId: requiredString,
            productId: requiredString,
            amount: { type: Number, required: true },
            status: requiredString,
            transactionId: requiredString,
            createdAt,
        },
        options,
    ),
    'payment',
);
