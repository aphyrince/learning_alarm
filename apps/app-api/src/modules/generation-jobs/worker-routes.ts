import { timingSafeEqual } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { HttpError } from '../../lib/http-error.js';
import type { GenerationJobService } from './service.js';

interface GenerationWorkerRouteOptions {
    service: GenerationJobService;
    serviceToken?: string;
}

function isValidServiceToken(provided: string | undefined, expected: string | undefined): boolean {
    if (!expected) {
        throw new HttpError(
            503,
            'SERVICE_AUTH_UNAVAILABLE',
            'Service authentication is not configured.',
        );
    }
    if (!provided) return false;
    const providedBytes = Buffer.from(provided);
    const expectedBytes = Buffer.from(expected);
    return (
        providedBytes.length === expectedBytes.length &&
        timingSafeEqual(providedBytes, expectedBytes)
    );
}

export const generationWorkerRoutes: FastifyPluginAsync<GenerationWorkerRouteOptions> = async (
    app,
    { service, serviceToken },
) => {
    app.post('/internal/v1/question-generation-jobs/process', async (request, reply) => {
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

        const processed = await service.processNext();
        if (!processed) return reply.code(204).send();
        return reply.code(200).send(processed);
    });
};
