import { createHash } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { HttpError } from '../../lib/http-error.js';
import type { RecommendationService } from './service.js';
import type { createPreparationPayments } from './preparation-payments.js';
import { recommendationInputSchema, recommendationResponseSchema } from './schemas.js';
import type { ProcessedGenerationJob } from '../generation-jobs/service.js';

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

const hashOf = (input: Pick<z.infer<typeof preparationRequestSchema>, 'studyPrompt' | 'difficulty' | 'customDifficulty' | 'challengePercent'>) =>
    createHash('sha256')
        .update(JSON.stringify({
            studyPrompt: input.studyPrompt,
            difficulty: input.difficulty,
            customDifficulty: input.customDifficulty ?? null,
            challengePercent: input.challengePercent,
        }))
        .digest('hex');

export function createPreparationService(
    payments: ReturnType<typeof createPreparationPayments>,
    recommendations: RecommendationService,
    options: {
        processQueuedJob?: (jobId: string) => Promise<ProcessedGenerationJob | null>;
        // 응답을 보낸 뒤에도 작업을 끝까지 실행한다. Vercel에서는 waitUntil을 쓴다.
        runInBackground?: (task: () => Promise<unknown>) => void;
        // 준비가 끝난 것을 처음 본 요청에서 부른다. 실패해도 준비 결과에는 영향을 주지 않는다.
        onReady?: (userId: string, preparation: { preparationId: string; localAlarmId: string }) => Promise<void>;
    } = {},
) {
    const notifyReady = async (userId: string, preparationId: string, localAlarmId: string) => {
        try {
            await options.onReady?.(userId, { preparationId, localAlarmId });
        } catch (error) {
            console.error('[preparation] ready notification failed', error);
        }
    };
    const service = {
        async create(userId: string, input: z.infer<typeof preparationRequestSchema>) {
            const { localAlarmId, ...recommendationInput } = input;
            const requestHash = hashOf(recommendationInput);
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
            if (preparation.status === 'ready') {
                await notifyReady(userId, preparation.id, preparation.localAlarmId);
            } else if (options.runInBackground) {
                // 앱이 상태를 묻지 않아도 서버가 문제를 만들고, 끝나면 푸시로 알린다.
                options.runInBackground(() => service.get(userId, localAlarmId));
            }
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
            let recommendation = await recommendations.get(userId, preparation.recommendationId);
            if (
                recommendation.status === 'queued' &&
                recommendation.jobId &&
                options.processQueuedJob
            ) {
                await options.processQueuedJob(recommendation.jobId);
                recommendation = await recommendations.get(userId, preparation.recommendationId);
            }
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
            if (status === 'ready') await notifyReady(userId, preparation.id, localAlarmId);
            return preparationSchema.parse({
                preparationId: preparation.id, localAlarmId, status, recommendation,
                requestPrice: preparation.requestPrice, penalty: preparation.penalty,
            });
        },
        async cancel(userId: string, localAlarmId: string, reason: 'deleted' | 'disabled' | 'settings_changed') {
            // 알람을 지우거나 설정을 바꾸면 보류해 둔 문제도 더 이상 쓸 수 없다.
            if (reason !== 'disabled') await payments.discardHeld(userId, localAlarmId);
            const preparation = await payments.findOpen(userId, localAlarmId);
            if (!preparation) return { cancelled: false };
            if (preparation.status === 'pending' && reason !== 'settings_changed') {
                await payments.fail(userId, preparation.id);
                return { cancelled: true, refunded: 'all' as const };
            }
            if (preparation.status === 'ready' && reason === 'disabled') {
                await payments.hold(userId, preparation.id);
                return { cancelled: true, refunded: 'penalty' as const, held: true };
            }
            await payments.refund(userId, preparation.id, 'penalty');
            return { cancelled: true, refunded: 'penalty' as const };
        },
        // 같은 설정이면 보류했던 문제를 준비 비용 없이 다시 쓴다.
        async resume(userId: string, input: z.infer<typeof preparationRequestSchema>) {
            const resumed = await payments.resume(userId, input.localAlarmId, hashOf(input));
            if (!resumed) return { resumed: false as const };
            return { resumed: true as const, preparation: await service.get(userId, input.localAlarmId) };
        },
    };
    return service;
}

export type PreparationService = ReturnType<typeof createPreparationService>;

export const preparationRoutes: FastifyPluginAsync<{ service: PreparationService }> = async (app, { service }) => {
    app.post('/question-preparations', async (request, reply) => {
        if (!request.userId) throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        const result = await service.create(request.userId, preparationRequestSchema.parse(request.body));
        return reply.code(result.created ? 201 : 200).send(result);
    });
    app.post('/question-preparations/resume', async (request) => {
        if (!request.userId) throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        return service.resume(request.userId, preparationRequestSchema.parse(request.body));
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
