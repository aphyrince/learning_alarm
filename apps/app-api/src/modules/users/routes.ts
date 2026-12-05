import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { HttpError } from '../../lib/http-error.js';
import { publicUserSchema } from './schemas.js';
import type { UserService } from './service.js';

interface UserRouteOptions {
    service: UserService;
}

const userIdSchema = z.uuid();

declare module 'fastify' {
    interface FastifyRequest {
        userId: string | null;
        userRole: 'user' | 'admin' | null;
    }
}

export const userRoutes: FastifyPluginAsync<UserRouteOptions> = async (app, { service }) => {
    app.get('/users/me', async (request) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        return publicUserSchema.parse(await service.getById(request.userId));
    });

    app.get('/users/:id', async (request) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        const { id } = z.object({ id: userIdSchema }).parse(request.params);
        if (id !== request.userId) throw new HttpError(404, 'USER_NOT_FOUND', 'User not found.');
        return publicUserSchema.parse(await service.getById(id));
    });

    app.delete('/users/me', async (request, reply) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        await service.deleteAccount(request.userId);
        return reply.code(204).send();
    });

    app.delete('/users/:id', async (request, reply) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        const { id } = z.object({ id: userIdSchema }).parse(request.params);
        if (id !== request.userId) throw new HttpError(404, 'USER_NOT_FOUND', 'User not found.');
        await service.deleteAccount(id);
        return reply.code(204).send();
    });
};
