import mongoose, { Schema } from 'mongoose';
import { options, requiredDate, requiredString } from './common.js';

export const AlarmHistory = mongoose.model(
    'AlarmHistory',
    new Schema(
        {
            alarmId: requiredString,
            userId: requiredString,
            questionId: requiredString,
            result: requiredString,
            startedAt: requiredDate,
            completedAt: requiredDate,
        },
        options,
    ),
    'alarm_history',
);
