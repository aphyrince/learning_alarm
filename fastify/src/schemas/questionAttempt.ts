import mongoose, { Schema } from 'mongoose';
import { options, requiredDate, requiredRef, requiredString } from './common.js';

export const QuestionAttempt = mongoose.model(
    'QuestionAttempt',
    new Schema(
        {
            userId: requiredRef('User'),
            questionId: requiredRef('Question'),
            submittedAnswer: requiredString,
            isCorrect: { type: Boolean, required: true },
            solvedAt: requiredDate,
            solveTime: { type: Number, required: true, min: 0 },
        },
        options,
    ),
    'question_attempt',
);
