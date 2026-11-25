import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { CoinAccount } from '../schemas/coinAccount.js';
import { Password } from '../schemas/password.js';
import { Session } from '../schemas/session.js';
import { User } from '../schemas/user.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { generateToken, getBearerToken, hashToken, SESSION_TTL_MS } from '../utils/token.js';
import { text } from '../utils/validation.js';

const password = z.string().min(8).max(128);
const signupBody = z.object({ name: text, password, email: z.email().optional() }).strict();
const loginBody = z.object({ name: text, password: z.string().min(1).max(128) }).strict();

// 존재하지 않는 사용자도 같은 시간이 걸리도록 비교할 더미 해시.
const dummyHash = hashPassword('dummy-password');

export const authRoutes: FastifyPluginAsync = async (app) => {
    app.post(
        '/auth/signup',
        { config: { rateLimit: { max: 10, timeWindow: '1 hour' } } },
        async (request, reply) => {
            const body = signupBody.parse(request.body);
            // 이름 중복은 unique 인덱스 오류로 409가 반환된다.
            const user = await User.create({
                name: body.name,
                ...(body.email === undefined ? {} : { email: body.email }),
            });
            try {
                await CoinAccount.create({ userId: user._id, balance: 0 });
                await Password.create({
                    userId: user._id,
                    password: await hashPassword(body.password),
                });
            } catch (error) {
                await Password.deleteOne({ userId: user._id });
                await CoinAccount.deleteOne({ userId: user._id });
                await User.deleteOne({ _id: user._id });
                throw error;
            }
            return reply.code(201).send(user);
        },
    );

    // 같은 IP에서 같은 이름으로 10분에 5번까지만 시도할 수 있다.
    app.post(
        '/auth/login',
        {
            config: {
                rateLimit: {
                    max: 5,
                    timeWindow: '10 minutes',
                    hook: 'preHandler',
                    keyGenerator: (request) => {
                        const name = (request.body as { name?: unknown } | null)?.name;
                        return `${request.ip}:${typeof name === 'string' ? name : ''}`;
                    },
                },
            },
        },
        async (request, reply) => {
            const body = loginBody.parse(request.body);
            const user = await User.findOne({ name: body.name });
            const saved = user
                ? await Password.findOne({ userId: user._id }).select('+password')
                : null;
            const valid = await verifyPassword(body.password, saved?.password ?? (await dummyHash));
            // 이름과 비밀번호 중 무엇이 틀렸는지 알 수 없게 같은 응답을 준다.
            if (!user || !saved || !valid) {
                return reply.code(401).send({ error: 'Invalid name or password' });
            }

            const token = generateToken();
            const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
            await Session.create({
                userId: user._id,
                tokenHash: hashToken(token),
                expiresAt,
            });
            return { token, expiresAt, user };
        },
    );

    app.post('/auth/logout', async (request, reply) => {
        const token = getBearerToken(request.headers.authorization);
        if (!token) {
            return reply.code(401).send({ error: 'Authentication required' });
        }
        const { deletedCount } = await Session.deleteOne({
            tokenHash: hashToken(token),
        });
        if (deletedCount === 0) {
            return reply.code(401).send({ error: 'Invalid or expired token' });
        }
        return reply.code(204).send();
    });
};
