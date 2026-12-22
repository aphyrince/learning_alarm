import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { HttpError } from '../../lib/http-error.js';
import type { EmailService } from './email-service.js';
import { signupVerificationBodySchema } from './schemas.js';

const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const password = z.string().min(8).max(128);
export const verifyEmailBody = z.object({ token }).strict();
export const verifyEmailCodeBody = z.object({ code: z.string().regex(/^\d{6}$/) }).strict();
const emailStatusResponse = z.object({
    email: z.email().nullable(),
    verified: z.boolean(),
    deliveryAvailable: z.boolean(),
});
export const resetRequestBody = z.object({ email: z.email().max(254) }).strict();
export const resetPasswordBody = z.object({ token, newPassword: password }).strict();
export const resetPasswordCodeBody = z
    .object({
        email: z.string().trim().pipe(z.email().max(254)),
        code: z.string().regex(/^\d{6}$/),
        newPassword: password,
    })
    .strict();
export const changePasswordBody = z
    .object({
        oldPassword: z.string().min(1).max(128),
        newPassword: password,
    })
    .strict();

export const emailPublicRoutes: FastifyPluginAsync<{ service: EmailService }> = async (
    app,
    { service },
) => {
    app.post('/auth/signup/verify-code', async (request, reply) => {
        const body = signupVerificationBodySchema.parse(request.body);
        await service.completeSignup(body.email, body.code, request.ip);
        return reply.code(204).send();
    });
    app.post('/auth/email/verify', async (request, reply) => {
        const body = verifyEmailBody.parse(request.body);
        await service.verify(body.token, request.ip);
        return reply.code(204).send();
    });
    app.post('/auth/password/reset/request', async (request, reply) => {
        const body = resetRequestBody.parse(request.body);
        await service.requestReset(body.email, request.ip);
        return reply.code(202).send();
    });
    app.post('/auth/password/reset', async (request, reply) => {
        const body = resetPasswordBody.parse(request.body);
        await service.reset(body.token, body.newPassword, request.ip);
        return reply.code(204).send();
    });
    app.post('/auth/password/reset/verify-code', async (request, reply) => {
        const body = resetPasswordCodeBody.parse(request.body);
        await service.resetWithCode(body.email, body.code, body.newPassword, request.ip);
        return reply.code(204).send();
    });
};

export const emailProtectedRoutes: FastifyPluginAsync<{ service: EmailService }> = async (
    app,
    { service },
) => {
    app.post('/auth/email/resend', async (request, reply) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        await service.resend(request.userId, request.ip);
        return reply.code(204).send();
    });
    app.post('/auth/email/verify-code', async (request, reply) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        const body = verifyEmailCodeBody.parse(request.body);
        await service.verifyCode(request.userId, body.code, request.ip);
        return reply.code(204).send();
    });
    app.get('/auth/email/status', async (request) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        return emailStatusResponse.parse(await service.status(request.userId));
    });
    app.post('/auth/password/change', async (request, reply) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        const body = changePasswordBody.parse(request.body);
        await service.change(request.userId, body.oldPassword, body.newPassword, request.ip);
        return reply.code(204).send();
    });
};
