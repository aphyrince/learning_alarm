import mongoose, { Schema } from 'mongoose';
import { options, requiredDate, requiredRef, requiredString } from './common.js';

export const AlarmHistory = mongoose.model(
    'AlarmHistory',
    new Schema(
        {
            alarmId: requiredString,
            userId: requiredRef('User'),
            questionId: requiredRef('Question'),
            result: requiredString,
            startedAt: requiredDate,
            completedAt: requiredDate,
        },
        options,
    ),
    'alarm_history',
);
