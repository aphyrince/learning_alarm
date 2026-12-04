import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { HttpError } from '../../lib/http-error.js';
import { recommendationInputSchema, recommendationResponseSchema } from './schemas.js';
import type { RecommendationService } from './service.js';

export const recommendationRoutes: FastifyPluginAsync<{ service: RecommendationService }> = async (app, { service }) => {
    app.post('/question-recommendations', async (request, reply) => {
        if (!request.userId) throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        const result = await service.create(request.userId, recommendationInputSchema.parse(request.body));
        return reply.code(result.created ? 201 : 200).send(recommendationResponseSchema.parse(result.recommendation));
    });
    app.get('/question-recommendations/:id', async (request) => {
        if (!request.userId) throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        const { id } = z.object({ id: z.uuid() }).strict().parse(request.params);
        return recommendationResponseSchema.parse(await service.get(request.userId, id));
    });
};
