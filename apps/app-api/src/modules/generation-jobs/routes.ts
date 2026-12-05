import type { FastifyPluginAsync } from 'fastify';
import { HttpError } from '../../lib/http-error.js';
import type { GenerationJobService } from './service.js';
import {
    createGenerationJobBodySchema,
    generationJobIdParamsSchema,
    generationJobResponseSchema,
} from './schemas.js';

interface GenerationJobRouteOptions {
    service: GenerationJobService;
    paidOnly?: boolean;
}

export const generationJobRoutes: FastifyPluginAsync<GenerationJobRouteOptions> = async (
    app,
    { service, paidOnly = false },
) => {
    app.post('/question-generation-jobs', async (request, reply) => {
        if (!request.userId) {
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        }
        if (paidOnly)
            throw new HttpError(
                410,
                'PREPARATION_REQUIRED',
                'Use the paid question-preparations endpoint.',
            );
        const input = createGenerationJobBodySchema.parse(request.body);
        const result = await service.create(request.userId, input);
        reply.header('location', `/v1/question-generation-jobs/${result.job.jobId}`);
        return reply
            .code(
                result.created || result.job.status === 'queued' || result.job.status === 'running'
                    ? 202
                    : 200,
            )
            .send({ job: generationJobResponseSchema.parse(result.job) });
    });

    app.get('/question-generation-jobs/:id', async (request) => {
        if (!request.userId) {
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        }
        const { id } = generationJobIdParamsSchema.parse(request.params);
        return generationJobResponseSchema.parse(await service.get(request.userId, id));
    });
};
