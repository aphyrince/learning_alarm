import { and, desc, eq, isNull } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { AppDatabase } from '../../db/client.js';
import { userMessages } from '../../db/schema/content.js';
import { HttpError } from '../../lib/http-error.js';

const messageSchema = z.object({
    id: z.uuid(),
    title: z.string(),
    content: z.string(),
    createdAt: z.date(),
});
const querySchema = z
    .object({
        limit: z.coerce.number().int().min(1).max(100).default(50),
        skip: z.coerce.number().int().min(0).max(100_000).default(0),
    })
    .strict();

export function createMessageRepository(db: AppDatabase) {
    return {
        list(userId: string, limit: number, skip: number) {
            return db
                .select({
                    id: userMessages.id,
                    title: userMessages.title,
                    content: userMessages.content,
                    createdAt: userMessages.createdAt,
                })
                .from(userMessages)
                .where(and(eq(userMessages.userId, userId), isNull(userMessages.deletedAt)))
                .orderBy(desc(userMessages.createdAt), desc(userMessages.id))
                .limit(limit)
                .offset(skip);
        },
    };
}

export function createMessageService(repository: ReturnType<typeof createMessageRepository>) {
    return {
        list: (userId: string, limit: number, skip: number) => repository.list(userId, limit, skip),
    };
}

// 로그인한 사용자 본인에게 온 메시지만 돌려준다.
export const messageRoutes: FastifyPluginAsync<{
    service: ReturnType<typeof createMessageService>;
}> = async (app, { service }) => {
    app.get('/messages', async (request) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        const { limit, skip } = querySchema.parse(request.query);
        return z.array(messageSchema).parse(await service.list(request.userId, limit, skip));
    });
};
