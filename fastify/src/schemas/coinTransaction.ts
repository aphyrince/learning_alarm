import mongoose, { Schema } from 'mongoose';
import { createdAt, options, requiredRef, requiredString } from './common.js';

export const CoinTransaction = mongoose.model(
    'CoinTransaction',
    new Schema(
        {
            userId: requiredRef('User'),
            amount: { type: Number, required: true },
            type: requiredString,
            description: requiredString,
            createdAt,
        },
        options,
    ),
    'coin_transaction',
);
