import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { requireAdmin } from '../plugins/authenticate.js';
import { Notice } from '../schemas/notice.js';
import { pageQuery, params, text } from '../utils/validation.js';

const noticeBody = z
    .object({ title: text, content: text, isPinned: z.boolean() })
    .strict();

export const noticeRoutes: FastifyPluginAsync = async (app) => {
    app.get('/notices', async (request) => {
        const { limit, skip } = pageQuery.parse(request.query);
        return Notice.find()
            .sort({ isPinned: -1, createdAt: -1, _id: -1 })
            .skip(skip)
            .limit(limit);
    });
    app.get('/notices/:id', async (request, reply) => {
        const { id: noticeId } = params.parse(request.params);
        const notice = await Notice.findById(noticeId);
        return notice ?? reply.code(404).send({ error: 'Notice not found' });
    });
    // 공지 등록은 관리자 전용이다.
    app.post('/notices', { onRequest: requireAdmin }, async (request, reply) => {
        const notice = await Notice.create(noticeBody.parse(request.body));
        return reply.code(201).send(notice);
    });
};
