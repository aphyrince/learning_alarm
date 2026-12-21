import { sql } from 'drizzle-orm';
import {
    boolean,
    check,
    integer,
    index,
    pgEnum,
    pgTable,
    jsonb,
    text,
    timestamp,
    uuid,
    varchar,
} from 'drizzle-orm/pg-core';
import { createdAt, updatedAt } from './common.js';
import { alarms } from './alarms.js';
import { questions, questionAttempts } from './questions.js';
import { users } from './users.js';

export const alarmHistoryResultEnum = pgEnum('alarm_history_result', [
    'correct',
    'wrong',
    'giveup',
    'coin_dismissed',
    'insufficient_funds',
]);

export const alarmHistories = pgTable(
    'alarm_histories',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        userId: uuid('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'restrict' }),
        alarmId: uuid('alarm_id').references(() => alarms.id, { onDelete: 'set null' }),
        questionId: uuid('question_id').references(() => questions.id, { onDelete: 'set null' }),
        questionAttemptId: uuid('question_attempt_id')
            .unique()
            .references(() => questionAttempts.id, {
                onDelete: 'set null',
            }),
        result: alarmHistoryResultEnum('result').notNull(),
        startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
        completedAt: timestamp('completed_at', { withTimezone: true }).notNull(),
        createdAt: createdAt(),
    },
    (table) => [
        index('alarm_histories_user_started_idx').on(table.userId, table.startedAt, table.id),
        check(
            'alarm_histories_completion_after_start',
            sql`${table.completedAt} >= ${table.startedAt}`,
        ),
    ],
);

export const notices = pgTable(
    'notices',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        title: varchar('title', { length: 200 }).notNull(),
        content: text('content').notNull(),
        isPinned: boolean('is_pinned').notNull().default(false),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
        deletedAt: timestamp('deleted_at', { withTimezone: true }),
    },
    (table) => [
        index('notices_pinned_created_idx').on(table.isPinned, table.createdAt),
        check('notices_title_not_empty', sql`length(trim(${table.title})) > 0`),
        check('notices_content_not_empty', sql`length(trim(${table.content})) > 0`),
    ],
);

// 운영자가 특정 사용자에게 보내는 개별 메시지. 앱의 알림함에 공지사항, 코인 내역과 함께 보여 준다.
export const userMessages = pgTable(
    'user_messages',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        userId: uuid('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        title: varchar('title', { length: 200 }).notNull(),
        content: text('content').notNull(),
        createdAt: createdAt(),
        deletedAt: timestamp('deleted_at', { withTimezone: true }),
    },
    (table) => [
        index('user_messages_user_created_idx').on(table.userId, table.createdAt),
        check('user_messages_title_not_empty', sql`length(trim(${table.title})) > 0`),
        check('user_messages_content_not_empty', sql`length(trim(${table.content})) > 0`),
    ],
);

export const outboxStatusEnum = pgEnum('outbox_status', ['pending', 'published']);

export const outboxEvents = pgTable(
    'outbox_events',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        topic: varchar('topic', { length: 100 }).notNull(),
        aggregateType: varchar('aggregate_type', { length: 80 }).notNull(),
        aggregateId: uuid('aggregate_id').notNull(),
        dedupeKey: varchar('dedupe_key', { length: 160 }).notNull().unique(),
        payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
        status: outboxStatusEnum('status').notNull().default('pending'),
        attemptCount: integer('attempt_count').notNull().default(0),
        availableAt: timestamp('available_at', { withTimezone: true }).notNull().defaultNow(),
        publishedAt: timestamp('published_at', { withTimezone: true }),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (table) => [
        index('outbox_events_pending_idx').on(table.status, table.availableAt),
        check('outbox_events_attempt_count_nonnegative', sql`${table.attemptCount} >= 0`),
    ],
);
