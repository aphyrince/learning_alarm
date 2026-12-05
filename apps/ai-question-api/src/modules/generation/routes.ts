import { timingSafeEqual } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { HttpError } from '../../lib/http-error.js';
import { generateQuestionRequestSchema, generatedQuestionSchema } from './schemas.js';
import { z } from 'zod';
import type { GenerationService } from './service.js';
import {
    matchRequestSchema,
    tagRequestSchema,
    type RecommendationAnalysisService,
} from './recommendation.js';

const generationResponseSchema = z
    .object({
        question: generatedQuestionSchema,
        generationAttempts: z.number().int().min(1).max(2),
        providerUsage: z.array(
            z
                .object({
                    provider: z.enum(['openai', 'anthropic', 'gemini', 'mock']),
                    role: z.enum(['generator', 'validator']),
                    inputTokens: z.number().int().nonnegative(),
                    outputTokens: z.number().int().nonnegative(),
                })
                .strict(),
        ),
    })
    .strict();

interface GenerationRouteOptions {
    serviceToken?: string;
    service: GenerationService;
    recommendationService?: RecommendationAnalysisService;
}

function isValidServiceToken(provided: string | undefined, expected: string | undefined): boolean {
    if (!expected)
        throw new HttpError(
            503,
            'SERVICE_AUTH_UNAVAILABLE',
            'Service authentication is not configured.',
        );
    if (!provided) return false;
    const providedBytes = Buffer.from(provided);
    const expectedBytes = Buffer.from(expected);
    return (
        providedBytes.length === expectedBytes.length &&
        timingSafeEqual(providedBytes, expectedBytes)
    );
}

export const generationRoutes: FastifyPluginAsync<GenerationRouteOptions> = async (
    app,
    { serviceToken, service, recommendationService },
) => {
    app.post('/internal/v1/questions/generate', async (request, reply) => {
        const serviceHeader = request.headers['x-service-token'];
        if (
            !isValidServiceToken(
                typeof serviceHeader === 'string' ? serviceHeader : undefined,
                serviceToken,
            )
        ) {
            throw new HttpError(
                401,
                'SERVICE_AUTH_REQUIRED',
                'Valid service authentication is required.',
            );
        }

        const input = generateQuestionRequestSchema.parse(request.body);
        const generated = await service.generate(input);
        const result = generationResponseSchema.safeParse(generated);
        if (!result.success) {
            throw new HttpError(
                502,
                'INVALID_GENERATED_QUESTION',
                'Question pipeline returned an invalid result.',
            );
        }
        return reply.code(200).send({ jobId: input.jobId, ...result.data });
    });

    for (const [path, action] of [
        ['/internal/v1/recommendations/tags', 'tags'],
        ['/internal/v1/recommendations/match', 'match'],
    ] as const) {
        app.post(path, async (request) => {
            const header = request.headers['x-service-token'];
            if (
                !isValidServiceToken(typeof header === 'string' ? header : undefined, serviceToken)
            ) {
                throw new HttpError(
                    401,
                    'SERVICE_AUTH_REQUIRED',
                    'Valid service authentication is required.',
                );
            }
            if (!recommendationService) {
                throw new HttpError(
                    503,
                    'AI_SERVICE_UNAVAILABLE',
                    'Recommendation analysis is unavailable.',
                );
            }
            if (action === 'tags')
                return recommendationService.tags(tagRequestSchema.parse(request.body));
            return recommendationService.match(matchRequestSchema.parse(request.body));
        });
    }
};
