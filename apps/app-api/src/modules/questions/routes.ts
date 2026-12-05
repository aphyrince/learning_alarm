import type { FastifyPluginAsync } from 'fastify';
import { HttpError } from '../../lib/http-error.js';
import type { QuestionService } from './service.js';
import {
    attemptResponseSchema,
    createAttemptBodySchema,
    listAttemptsQuerySchema,
    listQuestionsQuerySchema,
    questionIdParamsSchema,
    questionResponseSchema,
} from './schemas.js';

interface QuestionRouteOptions {
    service: QuestionService;
}

export const questionRoutes: FastifyPluginAsync<QuestionRouteOptions> = async (
    app,
    { service },
) => {
    app.get('/questions', async (request) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        const query = listQuestionsQuerySchema.parse(request.query);
        return (await service.list(request.userId, query.limit, query.skip)).map((question) =>
            questionResponseSchema.parse(question),
        );
    });

    app.get('/questions/:id', async (request) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        const { id } = questionIdParamsSchema.parse(request.params);
        return questionResponseSchema.parse(await service.getById(request.userId, id));
    });

    app.get('/question-attempts', async (request) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        const query = listAttemptsQuerySchema.parse(request.query);
        if (query.userId !== undefined && query.userId !== request.userId) {
            throw new HttpError(404, 'ATTEMPT_NOT_FOUND', 'Attempt history not found.');
        }
        return (await service.listAttempts(request.userId, query.limit, query.skip)).map(
            (attempt) => attemptResponseSchema.parse(attempt),
        );
    });

    app.post('/question-attempts', async (request, reply) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        const body = createAttemptBodySchema.parse(request.body);
        if (body.userId !== undefined && body.userId !== request.userId) {
            throw new HttpError(404, 'QUESTION_NOT_FOUND', 'Question not found.');
        }
        const result = await service.createAttempt(request.userId, body);
        const attempt = attemptResponseSchema.parse(result.attempt);
        return reply.code(result.status === 'created' ? 201 : 200).send(attempt);
    });
};
