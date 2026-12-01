import { sql } from 'drizzle-orm';
import {
    boolean,
    check,
    index,
    pgEnum,
    pgTable,
    primaryKey,
    smallint,
    time,
    timestamp,
    unique,
    uuid,
    varchar,
} from 'drizzle-orm/pg-core';
import { createdAt, updatedAt } from './common.js';
import { users } from './users.js';

export const questionDifficultyEnum = pgEnum('question_difficulty', ['쉬움', '보통', '어려움']);

export const alarms = pgTable(
    'alarms',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        userId: uuid('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'restrict' }),
        time: time('time').notNull(),
        timezone: varchar('timezone', { length: 64 }).notNull().default('Asia/Seoul'),
        isEnabled: boolean('is_enabled').notNull().default(true),
        memo: varchar('memo', { length: 30 }),
        studyPrompt: varchar('study_prompt', { length: 50 }).notNull(),
        difficulty: questionDifficultyEnum('difficulty').notNull().default('보통'),
        revision: smallint('revision').notNull().default(1),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
        deletedAt: timestamp('deleted_at', { withTimezone: true }),
    },
    (table) => [
        index('alarms_user_updated_idx').on(table.userId, table.updatedAt),
        check('alarms_study_prompt_not_empty', sql`length(trim(${table.studyPrompt})) > 0`),
        check('alarms_revision_positive', sql`${table.revision} > 0`),
    ],
);

export const alarmRepeatDays = pgTable(
    'alarm_repeat_days',
    {
        alarmId: uuid('alarm_id')
            .notNull()
            .references(() => alarms.id, { onDelete: 'cascade' }),
        weekday: smallint('weekday').notNull(),
    },
    (table) => [
        primaryKey({ columns: [table.alarmId, table.weekday], name: 'alarm_repeat_days_pk' }),
        check('alarm_repeat_days_weekday_valid', sql`${table.weekday} BETWEEN 0 AND 6`),
    ],
);
