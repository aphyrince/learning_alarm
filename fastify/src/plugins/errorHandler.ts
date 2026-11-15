import fp from 'fastify-plugin';
import mongoose from 'mongoose';
import { ZodError } from 'zod';

// fastify-plugin으로 감싸 다른 라우트 플러그인에도 오류 처리를 적용한다.
export const errorHandlerPlugin = fp(async (app) => {
    app.setErrorHandler((error, request, reply) => {
        // 요청 검증과 DB 스키마 검증 오류는 클라이언트 입력 오류로 처리한다.
        if (error instanceof ZodError) {
            return reply
                .code(400)
                .send({ error: 'Invalid request', details: error.issues });
        }
        if (
            error instanceof mongoose.Error.ValidationError ||
            error instanceof mongoose.Error.CastError
        ) {
            return reply.code(400).send({ error: 'Invalid data' });
        }
        // 고유 인덱스 위반(중복된 값)은 충돌로 응답한다.
        if (
            typeof error === 'object' &&
            error !== null &&
            'code' in error &&
            error.code === 11000
        ) {
            return reply.code(409).send({ error: 'Already exists' });
        }
        if (
            error instanceof Error &&
            'statusCode' in error &&
            typeof error.statusCode === 'number' &&
            error.statusCode < 500
        ) {
            return reply.code(error.statusCode).send({ error: error.message });
        }
        // 서버 오류의 상세 내용은 로그에만 남기고 응답에는 노출하지 않는다.
        request.log.error({ err: error }, 'Request failed');
        return reply.code(500).send({ error: 'Internal server error' });
    });
});
