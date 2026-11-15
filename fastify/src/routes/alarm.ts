import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { assertOwner } from '../plugins/authenticate.js';
import { AlarmHistory } from '../schemas/alarmHistory.js';
import { Question } from '../schemas/question.js';
import { User } from '../schemas/user.js';
import { date, id, text, userPageQuery } from '../utils/validation.js';

const historyBody = z
    .object({
        alarmId: text,
        userId: id,
        questionId: id,
        result: text,
        startedAt: date,
        completedAt: date,
    })
    .strict()
    .refine(
        (value) => Date.parse(value.completedAt) >= Date.parse(value.startedAt),
        {
            message: 'completedAt must not be before startedAt',
            path: ['completedAt'],
        },
    );

export const alarmRoutes: FastifyPluginAsync = async (app) => {
    app.get('/alarm-history', async (request) => {
        const { userId, limit, skip } = userPageQuery.parse(request.query);
        assertOwner(request, userId);
        return AlarmHistory.find({ userId })
            .sort({ startedAt: -1, _id: -1 })
            .skip(skip)
            .limit(limit);
    });
    app.post('/alarm-history', async (request, reply) => {
        const body = historyBody.parse(request.body);
        assertOwner(request, body.userId);
        // 알람 자체는 앱에서 관리하므로 서버에서는 사용자와 문제만 확인한다.
        const [user, question] = await Promise.all([
            User.exists({ _id: body.userId }),
            Question.exists({ _id: body.questionId }),
        ]);
        if (!user || !question)
            return reply
                .code(404)
                .send({ error: 'User or question not found' });
        const history = await AlarmHistory.create(body);
        return reply.code(201).send(history);
    });
};
