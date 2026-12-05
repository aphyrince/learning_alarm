import { desc, eq, isNull, and } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { AppDatabase } from '../../db/client.js';
import { notices } from '../../db/schema/content.js';
import { HttpError } from '../../lib/http-error.js';

const noticeSchema = z.object({
    id: z.uuid(),
    title: z.string(),
    content: z.string(),
    isPinned: z.boolean(),
    createdAt: z.date(),
});
const querySchema = z
    .object({
        limit: z.coerce.number().int().min(1).max(100).default(50),
        skip: z.coerce.number().int().min(0).max(100_000).default(0),
    })
    .strict();

export function createNoticeRepository(db: AppDatabase) {
    const fields = {
        id: notices.id,
        title: notices.title,
        content: notices.content,
        isPinned: notices.isPinned,
        createdAt: notices.createdAt,
    };
    return {
        list(limit: number, skip: number) {
            return db
                .select(fields)
                .from(notices)
                .where(isNull(notices.deletedAt))
                .orderBy(desc(notices.isPinned), desc(notices.createdAt), desc(notices.id))
                .limit(limit)
                .offset(skip);
        },
        async get(id: string) {
            const [item] = await db
                .select(fields)
                .from(notices)
                .where(and(eq(notices.id, id), isNull(notices.deletedAt)))
                .limit(1);
            return item ?? null;
        },
    };
}

export function createNoticeService(repository: ReturnType<typeof createNoticeRepository>) {
    return {
        list: (limit: number, skip: number) => repository.list(limit, skip),
        async get(id: string) {
            const item = await repository.get(id);
            if (!item) throw new HttpError(404, 'NOTICE_NOT_FOUND', 'Notice not found.');
            return item;
        },
    };
}

export const noticeRoutes: FastifyPluginAsync<{
    service: ReturnType<typeof createNoticeService>;
}> = async (app, { service }) => {
    app.get('/notices', async (request) => {
        const { limit, skip } = querySchema.parse(request.query);
        return z.array(noticeSchema).parse(await service.list(limit, skip));
    });
    app.get('/notices/:id', async (request) => {
        const { id } = z.object({ id: z.uuid() }).strict().parse(request.params);
        return noticeSchema.parse(await service.get(id));
    });
};
