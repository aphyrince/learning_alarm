import mongoose, { Schema } from 'mongoose';
import { createdAt, options, requiredRef, requiredString } from './common.js';

export const Payment = mongoose.model(
    'Payment',
    new Schema(
        {
            userId: requiredRef('User'),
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
