import { sql } from 'drizzle-orm';
import {
    boolean,
    check,
    index,
    integer,
    jsonb,
    pgEnum,
    pgTable,
    primaryKey,
    smallint,
    text,
    timestamp,
    unique,
    uniqueIndex,
    uuid,
    varchar,
} from 'drizzle-orm/pg-core';
import { createdAt, updatedAt } from './common.js';
import { alarms, questionDifficultyEnum } from './alarms.js';
import { users } from './users.js';

export const generationJobStatusEnum = pgEnum('generation_job_status', [
    'queued',
    'running',
    'succeeded',
    'failed',
    'cancelled',
]);

export const questionGenerationJobs = pgTable(
    'question_generation_jobs',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        userId: uuid('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'restrict' }),
        alarmId: uuid('alarm_id').references(() => alarms.id, { onDelete: 'set null' }),
        idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull(),
        requestHash: varchar('request_hash', { length: 64 }).notNull(),
        promptSnapshot: varchar('prompt_snapshot', { length: 50 }).notNull(),
        difficultySnapshot: questionDifficultyEnum('difficulty_snapshot').notNull(),
        status: generationJobStatusEnum('status').notNull().default('queued'),
        attemptCount: smallint('attempt_count').notNull().default(0),
        failureCode: varchar('failure_code', { length: 64 }),
        providerUsage: jsonb('provider_usage').$type<Record<string, unknown>>(),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
        expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    },
    (table) => [
        unique('question_generation_jobs_user_key_uq').on(table.userId, table.idempotencyKey),
        index('question_generation_jobs_status_created_idx').on(table.status, table.createdAt),
        index('question_generation_jobs_user_created_idx').on(table.userId, table.createdAt),
        check('question_generation_jobs_attempt_count_valid', sql`${table.attemptCount} >= 0`),
        check(
            'question_generation_jobs_prompt_not_empty',
            sql`length(trim(${table.promptSnapshot})) > 0`,
        ),
    ],
);

export const questions = pgTable(
    'questions',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        ownerUserId: uuid('owner_user_id').references(() => users.id, { onDelete: 'set null' }),
        generationJobId: uuid('generation_job_id').references(() => questionGenerationJobs.id, {
            onDelete: 'set null',
        }),
        topic: varchar('topic', { length: 100 }).notNull(),
        prompt: varchar('prompt', { length: 50 }).notNull(),
        question: text('question').notNull(),
        selections: jsonb('selections').$type<string[]>().notNull(),
        answer: text('answer').notNull(),
        explanation: text('explanation').notNull(),
        difficulty: questionDifficultyEnum('difficulty').notNull(),
        validationSummary: jsonb('validation_summary').$type<Record<string, unknown>>(),
        createdAt: createdAt(),
        deletedAt: timestamp('deleted_at', { withTimezone: true }),
    },
    (table) => [
        uniqueIndex('questions_generation_job_uq')
            .on(table.generationJobId)
            .where(sql`${table.generationJobId} IS NOT NULL`),
        index('questions_created_idx').on(table.createdAt, table.id),
        index('questions_owner_created_idx').on(table.ownerUserId, table.createdAt),
        check('questions_topic_not_empty', sql`length(trim(${table.topic})) > 0`),
        check('questions_prompt_not_empty', sql`length(trim(${table.prompt})) > 0`),
        check('questions_question_not_empty', sql`length(trim(${table.question})) > 0`),
        check(
            'questions_selections_array',
            sql`jsonb_typeof(${table.selections}) = 'array' AND jsonb_array_length(${table.selections}) >= 2`,
        ),
        check(
            'questions_answer_is_selection',
            sql`${table.selections} ? ${table.answer}`,
        ),
    ],
);

export const alarmSessionStatusEnum = pgEnum('alarm_session_status', [
    'queued',
    'ready',
    'completed',
    'failed',
    'cancelled',
    'expired',
]);

export const alarmSessions = pgTable(
    'alarm_sessions',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        userId: uuid('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'restrict' }),
        alarmId: uuid('alarm_id')
            .notNull()
            .references(() => alarms.id, { onDelete: 'restrict' }),
        generationJobId: uuid('generation_job_id')
            .notNull()
            .references(() => questionGenerationJobs.id, { onDelete: 'restrict' }),
        questionId: uuid('question_id').references(() => questions.id, { onDelete: 'restrict' }),
        idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull(),
        status: alarmSessionStatusEnum('status').notNull().default('queued'),
        startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
        completedAt: timestamp('completed_at', { withTimezone: true }),
        expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    },
    (table) => [
        unique('alarm_sessions_generation_job_uq').on(table.generationJobId),
        unique('alarm_sessions_user_key_uq').on(table.userId, table.idempotencyKey),
        index('alarm_sessions_user_started_idx').on(table.userId, table.startedAt),
        check(
            'alarm_sessions_completion_after_start',
            sql`${table.completedAt} IS NULL OR ${table.completedAt} >= ${table.startedAt}`,
        ),
    ],
);

export const questionAttempts = pgTable(
    'question_attempts',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        userId: uuid('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'restrict' }),
        questionId: uuid('question_id')
            .notNull()
            .references(() => questions.id, { onDelete: 'restrict' }),
        alarmSessionId: uuid('alarm_session_id').references(() => alarmSessions.id, {
            onDelete: 'restrict',
        }),
        submittedAnswer: text('submitted_answer').notNull(),
        isCorrect: boolean('is_correct').notNull(),
        solvedAt: timestamp('solved_at', { withTimezone: true }).notNull().defaultNow(),
        solveTimeSeconds: integer('solve_time_seconds').notNull(),
        idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull(),
        requestHash: varchar('request_hash', { length: 64 }),
        createdAt: createdAt(),
    },
    (table) => [
        unique('question_attempts_user_key_uq').on(table.userId, table.idempotencyKey),
        uniqueIndex('question_attempts_alarm_session_uq')
            .on(table.alarmSessionId)
            .where(sql`${table.alarmSessionId} IS NOT NULL`),
        index('question_attempts_user_solved_idx').on(
            table.userId,
            table.solvedAt,
            table.id,
        ),
        check('question_attempts_answer_not_empty', sql`length(trim(${table.submittedAnswer})) > 0`),
        check('question_attempts_solve_time_nonnegative', sql`${table.solveTimeSeconds} >= 0`),
    ],
);

export const questionRewardClaims = pgTable(
    'question_reward_claims',
    {
        userId: uuid('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'restrict' }),
        questionId: uuid('question_id')
            .notNull()
            .references(() => questions.id, { onDelete: 'restrict' }),
        questionAttemptId: uuid('question_attempt_id')
            .notNull()
            .unique()
            .references(() => questionAttempts.id, { onDelete: 'restrict' }),
        createdAt: createdAt(),
    },
    (table) => [
        primaryKey({
            columns: [table.userId, table.questionId],
            name: 'question_reward_claims_user_question_pk',
        }),
    ],
);
