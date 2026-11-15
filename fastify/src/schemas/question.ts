import mongoose, { Schema } from 'mongoose';
import { createdAt, options, requiredString } from './common.js';

export const Question = mongoose.model(
    'Question',
    new Schema(
        {
            topic: requiredString,
            prompt: requiredString,
            question: requiredString,
            selections: { type: [String], required: true },
            answer: requiredString,
            explanation: requiredString,
            difficulty: requiredString,
            createdAt,
        },
        options,
    ),
    'question',
);
