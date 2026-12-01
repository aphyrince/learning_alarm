import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { HttpError } from '../../lib/http-error.js';
import type { AuthService } from './service.js';
import {
    loginBodySchema,
    loginResponseSchema,
    signupBodySchema,
    signupResponseSchema,
} from './schemas.js';

interface AuthRouteOptions {
    service: AuthService;
}

const bearerToken = z.string().regex(/^Bearer ([A-Za-z0-9_-]+)$/);

export const authRoutes: FastifyPluginAsync<AuthRouteOptions> = async (app, { service }) => {
    app.post('/auth/signup', async (request, reply) => {
        const body = signupBodySchema.parse(request.body);
        const user = signupResponseSchema.parse(
            await service.signup(
                {
                    name: body.name,
                    password: body.password,
                    ...(body.email === undefined ? {} : { email: body.email }),
                },
                request.ip,
            ),
        );
        return reply.code(201).send(user);
    });

    app.post('/auth/login', async (request) => {
        const body = loginBodySchema.parse(request.body);
        const result = await service.login(body, request.ip);
        return loginResponseSchema.parse(result);
    });

    app.post('/auth/logout', async (request, reply) => {
        const tokenResult = bearerToken.safeParse(request.headers.authorization);
        if (!tokenResult.success) {
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        }

        await service.logout(tokenResult.data.slice('Bearer '.length));
        return reply.code(204).send();
    });
};
