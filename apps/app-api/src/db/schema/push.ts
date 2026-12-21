import { index, pgTable, uuid, varchar } from 'drizzle-orm/pg-core';
import { createdAt, updatedAt } from './common.js';
import { users } from './users.js';

// 기기별 Expo 푸시 토큰. 같은 기기에서 다른 계정으로 로그인하면 마지막 계정으로 옮겨진다.
export const pushTokens = pgTable(
    'push_tokens',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        userId: uuid('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        token: varchar('token', { length: 255 }).notNull().unique('push_tokens_token_uq'),
        platform: varchar('platform', { length: 10 }).notNull(),
        locale: varchar('locale', { length: 10 }).notNull().default('ko'),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (table) => [index('push_tokens_user_idx').on(table.userId)],
);
