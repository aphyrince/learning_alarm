import mongoose, { Schema } from 'mongoose';
import { createdAt, options, requiredString } from './common.js';

export const User = mongoose.model(
    'User',
    new Schema(
        {
            name: { ...requiredString, unique: true },
            email: String,
            createdAt,
        },
        options,
    ),
    'user',
);
