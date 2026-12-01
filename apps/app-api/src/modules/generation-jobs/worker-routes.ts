import { timingSafeEqual } from 'node:crypto';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { HttpError } from '../../lib/http-error.js';
import type { GenerationJobService } from './service.js';

interface GenerationWorkerRouteOptions {
    service: GenerationJobService;
    serviceToken?: string;
    cronSecret?: string;
}

function matchesSecret(provided: string | undefined, expected: string | undefined): boolean {
    if (!provided || !expected) return false;
    const providedBytes = Buffer.from(provided);
    const expectedBytes = Buffer.from(expected);
    return (
        providedBytes.length === expectedBytes.length &&
        timingSafeEqual(providedBytes, expectedBytes)
    );
}

function isAuthorized(
    request: FastifyRequest,
    serviceToken: string | undefined,
    cronSecret: string | undefined,
): boolean {
    if (!serviceToken && !cronSecret) {
        throw new HttpError(
            503,
            'SERVICE_AUTH_UNAVAILABLE',
            'Service authentication is not configured.',
        );
    }
    const serviceHeader = request.headers['x-service-token'];
    const authorization = request.headers.authorization;
    const bearerToken =
        typeof authorization === 'string' && authorization.startsWith('Bearer ')
            ? authorization.slice('Bearer '.length)
            : undefined;
    return (
        matchesSecret(
            typeof serviceHeader === 'string' ? serviceHeader : undefined,
            serviceToken,
        ) || matchesSecret(bearerToken, cronSecret)
    );
}

export const generationWorkerRoutes: FastifyPluginAsync<GenerationWorkerRouteOptions> = async (
    app,
    { service, serviceToken, cronSecret },
) => {
    const processJob = async (request: FastifyRequest, reply: FastifyReply) => {
        if (!isAuthorized(request, serviceToken, cronSecret)) {
            throw new HttpError(
                401,
                'SERVICE_AUTH_REQUIRED',
                'Valid service authentication is required.',
            );
        }

        const processed = await service.processNext();
        if (!processed) return reply.code(204).send();
        return reply.code(200).send(processed);
    };

    app.post('/internal/v1/question-generation-jobs/process', processJob);
    app.get('/internal/v1/question-generation-jobs/process', processJob);
};
