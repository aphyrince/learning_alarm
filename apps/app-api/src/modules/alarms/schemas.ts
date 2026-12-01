import { z } from 'zod';

const weekdaySchema = z.number().int().min(0).max(6);
const repeatDaysSchema = z
    .array(weekdaySchema)
    .max(7)
    .refine((days) => new Set(days).size === days.length, 'Repeat days must be unique.');

const alarmFields = {
    time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
    repeatDays: repeatDaysSchema,
    isEnabled: z.boolean(),
    memo: z.string().max(30).optional(),
    studyPrompt: z.string().trim().min(1).max(50),
    difficulty: z.enum(['쉬움', '보통', '어려움']),
};

export const alarmIdParamsSchema = z.object({ id: z.uuid() }).strict();

export const listAlarmsQuerySchema = z
    .object({
        limit: z.coerce.number().int().min(1).max(100).default(50),
        skip: z.coerce.number().int().min(0).max(100_000).default(0),
        userId: z.uuid().optional(),
    })
    .strict();

export const createAlarmBodySchema = z
    .object({
        ...alarmFields,
        isEnabled: alarmFields.isEnabled.default(true),
    })
    .strict();

export const updateAlarmBodySchema = z
    .object({
        ...alarmFields,
        revision: z.number().int().positive().optional(),
    })
    .partial()
    .strict()
    .refine((body) => Object.keys(body).some((key) => key !== 'revision'), {
        message: 'At least one alarm field must be provided.',
    });

export const alarmResponseSchema = z.object({
    id: z.uuid(),
    userId: z.uuid(),
    time: z.string(),
    repeatDays: repeatDaysSchema,
    isEnabled: z.boolean(),
    memo: z.string().optional(),
    studyPrompt: z.string(),
    difficulty: z.enum(['쉬움', '보통', '어려움']),
    timezone: z.string(),
    revision: z.number().int().positive(),
    createdAt: z.date(),
    updatedAt: z.date(),
});

export type AlarmInput = z.infer<typeof createAlarmBodySchema>;
export type AlarmUpdate = z.infer<typeof updateAlarmBodySchema>;
export type AlarmResponse = z.infer<typeof alarmResponseSchema>;
