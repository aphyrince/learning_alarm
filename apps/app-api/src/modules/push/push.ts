import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { AppDatabase } from '../../db/client.js';
import { pushTokens } from '../../db/schema/push.js';
import { questionPreparations } from '../../db/schema/questions.js';
import { HttpError } from '../../lib/http-error.js';

const locales = ['ko', 'en', 'ja'] as const;
type Locale = (typeof locales)[number];

const tokenSchema = z.string().max(255).regex(/^Expo(nent)?PushToken\[[^\]]+\]$/);
const registerSchema = z
    .object({
        token: tokenSchema,
        platform: z.enum(['ios', 'android']),
        locale: z.enum(locales).default('ko'),
    })
    .strict();
const removeSchema = z.object({ token: tokenSchema }).strict();

export interface PushMessage {
    to: string;
    title: string;
    body: string;
    data: Record<string, string>;
    channelId?: string;
}

// 토큰별 결과. 기기에서 앱이 지워졌으면 invalid로 알려 토큰을 지운다.
export type PushSendResult = 'ok' | 'invalid' | 'error';
export type PushSender = (messages: PushMessage[]) => Promise<PushSendResult[]>;

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_BATCH_SIZE = 100;

// Expo 푸시 서비스로 보낸다. 무료이며, Expo 계정에서 푸시 보안을 켰다면 액세스 토큰이 필요하다.
export function createExpoPushSender(
    options: { accessToken?: string; fetch?: typeof fetch; timeoutMs?: number } = {},
): PushSender {
    const send = options.fetch ?? fetch;
    return async (messages) => {
        const results: PushSendResult[] = [];
        for (let start = 0; start < messages.length; start += EXPO_BATCH_SIZE) {
            const batch = messages.slice(start, start + EXPO_BATCH_SIZE);
            const response = await send(EXPO_PUSH_URL, {
                method: 'POST',
                headers: {
                    accept: 'application/json',
                    'content-type': 'application/json',
                    ...(options.accessToken
                        ? { authorization: `Bearer ${options.accessToken}` }
                        : {}),
                },
                body: JSON.stringify(batch.map((message) => ({ ...message, sound: 'default', priority: 'high' }))),
                signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
            });
            if (!response.ok) {
                results.push(...batch.map(() => 'error' as const));
                continue;
            }
            const body = (await response.json()) as {
                data?: { status?: string; details?: { error?: string } }[];
            };
            batch.forEach((_, index) => {
                const ticket = body.data?.[index];
                if (ticket?.status === 'ok') results.push('ok');
                else if (ticket?.details?.error === 'DeviceNotRegistered') results.push('invalid');
                else results.push('error');
            });
        }
        return results;
    };
}

export function createPushRepository(db: AppDatabase) {
    return {
        async register(userId: string, input: z.infer<typeof registerSchema>) {
            await db
                .insert(pushTokens)
                .values({ userId, ...input })
                .onConflictDoUpdate({
                    target: pushTokens.token,
                    set: {
                        userId,
                        platform: input.platform,
                        locale: input.locale,
                        updatedAt: sql`now()`,
                    },
                });
        },
        async remove(userId: string, token: string) {
            await db
                .delete(pushTokens)
                .where(and(eq(pushTokens.userId, userId), eq(pushTokens.token, token)));
        },
        tokensOf(userId: string) {
            return db
                .select({ token: pushTokens.token, locale: pushTokens.locale })
                .from(pushTokens)
                .where(eq(pushTokens.userId, userId));
        },
        async removeTokens(tokens: string[]) {
            if (tokens.length) await db.delete(pushTokens).where(inArray(pushTokens.token, tokens));
        },
        // 처음 부른 쪽만 true를 받는다. 여러 요청이 동시에 준비 완료를 보더라도 푸시는 한 번만 간다.
        async claimReadyNotification(userId: string, preparationId: string) {
            const rows = await db
                .update(questionPreparations)
                .set({ readyNotifiedAt: sql`now()` })
                .where(
                    and(
                        eq(questionPreparations.id, preparationId),
                        eq(questionPreparations.userId, userId),
                        eq(questionPreparations.status, 'ready'),
                        isNull(questionPreparations.readyNotifiedAt),
                    ),
                )
                .returning({ id: questionPreparations.id });
            return rows.length > 0;
        },
    };
}

const readyText: Record<Locale, { title: string; body: string }> = {
    ko: { title: '문제 준비 완료', body: '다음 알람에서 풀 문제가 준비됐어요.' },
    en: { title: 'Question ready', body: 'The question for your next alarm is ready.' },
    ja: { title: '問題の準備完了', body: '次のアラームで解く問題の準備ができました。' },
};
const localeOf = (value: string): Locale =>
    (locales as readonly string[]).includes(value) ? (value as Locale) : 'ko';

export function createPushService(
    repository: ReturnType<typeof createPushRepository>,
    sender: PushSender,
) {
    return {
        register: (userId: string, input: z.infer<typeof registerSchema>) =>
            repository.register(userId, input),
        remove: (userId: string, token: string) => repository.remove(userId, token),
        async notifyPreparationReady(
            userId: string,
            preparation: { preparationId: string; localAlarmId: string },
        ) {
            if (!(await repository.claimReadyNotification(userId, preparation.preparationId))) return;
            const tokens = await repository.tokensOf(userId);
            if (!tokens.length) return;
            const results = await sender(
                tokens.map(({ token, locale }) => ({
                    to: token,
                    ...readyText[localeOf(locale)],
                    // 앱은 이 값으로 같은 준비 완료를 두 번 보여주지 않는다.
                    data: { type: 'preparation_ready', ...preparation },
                    channelId: 'info',
                })),
            );
            await repository.removeTokens(
                tokens.filter((_, index) => results[index] === 'invalid').map(({ token }) => token),
            );
        },
    };
}

export type PushService = ReturnType<typeof createPushService>;

export const pushRoutes: FastifyPluginAsync<{ service: PushService }> = async (app, { service }) => {
    app.put('/push-tokens', async (request, reply) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        await service.register(request.userId, registerSchema.parse(request.body));
        return reply.code(204).send();
    });
    app.delete('/push-tokens', async (request, reply) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        await service.remove(request.userId, removeSchema.parse(request.body).token);
        return reply.code(204).send();
    });
};
