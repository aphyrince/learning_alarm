import { timingSafeEqual } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { HttpError } from '../../lib/http-error.js';
import {
    generateQuestionRequestSchema,
    generatedQuestionSchema,
} from './schemas.js';
import type { GenerationService } from './service.js';

interface GenerationRouteOptions {
    serviceToken?: string;
    service: GenerationService;
}

function isValidServiceToken(provided: string | undefined, expected: string | undefined): boolean {
    if (!expected) throw new HttpError(503, 'SERVICE_AUTH_UNAVAILABLE', 'Service authentication is not configured.');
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
    { serviceToken, service },
) => {
    app.post('/internal/v1/questions/generate', async (request, reply) => {
        const serviceHeader = request.headers['x-service-token'];
        if (
            !isValidServiceToken(
                typeof serviceHeader === 'string' ? serviceHeader : undefined,
                serviceToken,
            )
        ) {
            throw new HttpError(401, 'SERVICE_AUTH_REQUIRED', 'Valid service authentication is required.');
        }

        const input = generateQuestionRequestSchema.parse(request.body);
        const generated = await service.generate(input);
        const result = generatedQuestionSchema.safeParse(generated);
        if (!result.success) {
            throw new HttpError(502, 'INVALID_GENERATED_QUESTION', 'Question provider returned an invalid result.');
        }
        return reply.code(200).send({ jobId: input.jobId, question: result.data });
    });
};
