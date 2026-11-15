import mongoose, { Schema } from 'mongoose';
import { options, requiredDate, requiredString } from './common.js';

export const QuestionAttempt = mongoose.model(
    'QuestionAttempt',
    new Schema(
        {
            userId: requiredString,
            questionId: requiredString,
            submittedAnswer: requiredString,
            isCorrect: { type: Boolean, required: true },
            solvedAt: requiredDate,
            solveTime: { type: Number, required: true, min: 0 },
        },
        options,
    ),
    'question_attempt',
);
