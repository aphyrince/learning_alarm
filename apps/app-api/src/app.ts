import Fastify, { type FastifyServerOptions } from 'fastify';
import { ZodError } from 'zod';

interface BuildAppOptions {
    logger?: FastifyServerOptions['logger'];
    logLevel?: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
    databaseCheck?: () => Promise<void>;
}

const redactedLogger = {
    level: 'info',
    redact: {
        paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            'req.headers["x-admin-token"]',
            'req.headers["x-service-token"]',
        ],
        censor: '[REDACTED]',
    },
};

export function buildApp(options: BuildAppOptions = {}) {
    const app = Fastify({
        logger:
            options.logger ??
            {
                ...redactedLogger,
                level: options.logLevel ?? 'info',
            },
        pluginTimeout: 15000,
    });

    app.setErrorHandler((error, request, reply) => {
        if (error instanceof ZodError) {
            return reply.code(400).send({
                error: {
                    code: 'INVALID_REQUEST',
                    message: 'Request validation failed.',
                    requestId: request.id,
                    details: error.issues.map((issue) => ({
                        path: issue.path.map(String),
                        code: issue.code,
                    })),
                },
            });
        }

        const requestedStatusCode =
            error instanceof Error &&
            'statusCode' in error &&
            typeof error.statusCode === 'number'
                ? error.statusCode
                : undefined;
        const statusCode =
            requestedStatusCode !== undefined &&
            requestedStatusCode >= 400 &&
            requestedStatusCode < 500
                ? requestedStatusCode
                : 500;

        if (statusCode === 500) {
            request.log.error({ err: error }, 'Unhandled request error');
        }

        const code = statusCode === 404 ? 'NOT_FOUND' : 'REQUEST_REJECTED';
        const message = statusCode === 404 ? 'Resource not found.' : 'Request could not be completed.';

        return reply.code(statusCode).send({
            error: {
                code,
                message,
                requestId: request.id,
            },
        });
    });

    app.setNotFoundHandler((request, reply) =>
        reply.code(404).send({
            error: {
                code: 'NOT_FOUND',
                message: 'Resource not found.',
                requestId: request.id,
            },
        }),
    );

    app.get('/health', async () => ({ status: 'ok' }));
    app.get('/ready', async (request, reply) => {
        if (!options.databaseCheck) {
            return reply.code(503).send({ status: 'not_ready' });
        }

        try {
            await options.databaseCheck();
            return { status: 'ok' };
        } catch (error) {
            request.log.warn(
                { errorType: error instanceof Error ? error.name : 'UnknownError' },
                'Database readiness check failed',
            );
            return reply.code(503).send({ status: 'not_ready' });
        }
    });

    return app;
}
