import { createHash } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { HttpError } from '../../lib/http-error.js';
import type { RecommendationService } from './service.js';
import type { createPreparationPayments } from './preparation-payments.js';
import { recommendationInputSchema, recommendationResponseSchema } from './schemas.js';

export const preparationRequestSchema = z.object({
    localAlarmId: z.uuid(),
    ...recommendationInputSchema.shape,
}).strict();
const preparationSchema = z.object({
    preparationId: z.uuid(),
    localAlarmId: z.uuid(),
    status: z.enum(['pending', 'ready', 'failed', 'cancelled']),
    failureCode: z.string().optional(),
    requestPrice: z.number().int().optional(),
    penalty: z.number().int().optional(),
    recommendation: recommendationResponseSchema.optional(),
});
const createPreparationResponseSchema = preparationSchema.extend({ created: z.boolean() });

export function createPreparationService(
    payments: ReturnType<typeof createPreparationPayments>,
    recommendations: RecommendationService,
) {
    return {
        async create(userId: string, input: z.infer<typeof preparationRequestSchema>) {
            const { localAlarmId, ...recommendationInput } = input;
            const requestHash = createHash('sha256')
                .update(JSON.stringify({
                    studyPrompt: recommendationInput.studyPrompt,
                    difficulty: recommendationInput.difficulty,
                    customDifficulty: recommendationInput.customDifficulty ?? null,
                    challengePercent: recommendationInput.challengePercent,
                }))
                .digest('hex');
            const reserved = await payments.reserve(userId, {
                localAlarmId,
                requestId: recommendationInput.requestId,
                requestHash,
            });
            recommendationInput.requestId = reserved.preparation.requestId;
            let result;
            try {
                result = await recommendations.create(userId, recommendationInput);
            } catch (error) {
                if (reserved.preparation.status === 'pending') {
                    try {
                        await payments.fail(userId, reserved.preparation.id);
                    } catch (refundError) {
                        throw new AggregateError([error, refundError], 'Question preparation failed and its refund needs retry.');
                    }
                }
                if (error instanceof HttpError && [502, 503].includes(error.statusCode)) {
                    return createPreparationResponseSchema.parse({
                        preparationId: reserved.preparation.id,
                        localAlarmId,
                        status: 'failed',
                        failureCode: error.code,
                        created: false,
                    });
                }
                throw error;
            }
            if (result.recommendation.status === 'failed' || result.recommendation.status === 'cancelled') {
                if (reserved.preparation.status === 'pending') await payments.fail(userId, reserved.preparation.id);
                return createPreparationResponseSchema.parse({
                    preparationId: reserved.preparation.id,
                    localAlarmId,
                    status: result.recommendation.status,
                    recommendation: result.recommendation,
                    created: false,
                });
            }
            const state = result.recommendation.status === 'ready' ? 'ready' : 'pending';
            const preparation = await payments.attach(userId, reserved.preparation.id, result.recommendation.recommendationId, state);
            return createPreparationResponseSchema.parse({
                preparationId: preparation.id,
                localAlarmId: preparation.localAlarmId,
                status: preparation.status,
                recommendation: result.recommendation,
                created: reserved.created && result.created,
            });
        },
        async get(userId: string, localAlarmId: string) {
            const preparation = await payments.findOpen(userId, localAlarmId);
            if (!preparation) return null;
            if (!preparation.recommendationId) {
                return preparationSchema.parse({
                    preparationId: preparation.id, localAlarmId, status: 'pending',
                    requestPrice: preparation.requestPrice, penalty: preparation.penalty,
                });
            }
            const recommendation = await recommendations.get(userId, preparation.recommendationId);
            if (recommendation.status === 'failed' || recommendation.status === 'cancelled') {
                await payments.fail(userId, preparation.id);
                return preparationSchema.parse({
                    preparationId: preparation.id, localAlarmId, status: 'failed',
                    requestPrice: preparation.requestPrice, penalty: preparation.penalty,
                    recommendation,
                });
            }
            const status = recommendation.status === 'ready' ? 'ready' : 'pending';
            await payments.attach(userId, preparation.id, recommendation.recommendationId, status);
            return preparationSchema.parse({
                preparationId: preparation.id, localAlarmId, status, recommendation,
                requestPrice: preparation.requestPrice, penalty: preparation.penalty,
            });
        },
        async cancel(userId: string, localAlarmId: string, reason: 'deleted' | 'disabled' | 'settings_changed') {
            const preparation = await payments.findOpen(userId, localAlarmId);
            if (!preparation) return { cancelled: false };
            if (preparation.status === 'pending' && reason !== 'settings_changed') {
                await payments.fail(userId, preparation.id);
                return { cancelled: true, refunded: 'all' as const };
            }
            await payments.refund(userId, preparation.id, 'penalty');
            return { cancelled: true, refunded: 'penalty' as const };
        },
    };
}

export type PreparationService = ReturnType<typeof createPreparationService>;

export const preparationRoutes: FastifyPluginAsync<{ service: PreparationService }> = async (app, { service }) => {
    app.post('/question-preparations', async (request, reply) => {
        if (!request.userId) throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        const result = await service.create(request.userId, preparationRequestSchema.parse(request.body));
        return reply.code(result.created ? 201 : 200).send(result);
    });
    app.get('/question-preparations/:localAlarmId', async (request) => {
        if (!request.userId) throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        const { localAlarmId } = z.object({ localAlarmId: z.uuid() }).strict().parse(request.params);
        return service.get(request.userId, localAlarmId);
    });
    app.delete('/question-preparations/:localAlarmId', async (request) => {
        if (!request.userId) throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        const { localAlarmId } = z.object({ localAlarmId: z.uuid() }).strict().parse(request.params);
        const { reason } = z.object({ reason: z.enum(['deleted', 'disabled', 'settings_changed']).default('deleted') }).strict().parse(request.query);
        return service.cancel(request.userId, localAlarmId, reason);
    });
};
