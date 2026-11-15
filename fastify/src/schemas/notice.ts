import mongoose, { Schema } from 'mongoose';
import { createdAt, options, requiredString } from './common.js';

export const Notice = mongoose.model(
    'Notice',
    new Schema(
        {
            title: requiredString,
            content: requiredString,
            createdAt,
            isPinned: { type: Boolean, required: true },
        },
        options,
    ),
    'notice',
);
