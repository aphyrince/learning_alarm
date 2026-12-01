import type { onRequestAsyncHookHandler } from 'fastify';
import { HttpError } from '../../lib/http-error.js';
import type { AuthService } from './service.js';

export function createAuthenticateHook(service: AuthService): onRequestAsyncHookHandler {
    return async (request) => {
        const authorization = request.headers.authorization;
        if (!authorization?.startsWith('Bearer ')) {
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        }

        const token = authorization.slice('Bearer '.length);
        if (!/^[A-Za-z0-9_-]+$/.test(token)) {
            throw new HttpError(401, 'INVALID_SESSION', 'Invalid or expired session.');
        }

        const session = await service.authenticate(token);
        request.userId = session.userId;
        request.userRole = session.role;
    };
}
