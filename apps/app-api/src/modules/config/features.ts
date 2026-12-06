import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { emailVerificationPolicy } from '../auth/email-service.js';

export const featureConfigSchema = z.object({
    socialAuth: z.object({
        mode: z.enum(['disabled', 'mock', 'live']),
        providers: z.object({ apple: z.boolean(), google: z.boolean(), naver: z.boolean() }),
        // Public OAuth identifier only; the secret never leaves the server.
        naverClientId: z.string().nullable(),
    }),
    emailVerification: z.object({
        enabled: z.boolean(),
        codeLength: z.number().int(),
        resendCooldownSeconds: z.number().int(),
        codeTtlSeconds: z.number().int(),
        maxAttempts: z.number().int(),
    }),
    purchases: z.object({
        mode: z.enum(['disabled', 'mock', 'sandbox', 'live']),
        stores: z.object({ ios: z.boolean(), android: z.boolean() }),
    }),
});

export type FeatureConfig = z.infer<typeof featureConfigSchema>;

export interface FeatureConfigInput {
    socialAuthMode: 'disabled' | 'mock' | 'live';
    socialProviders: { apple: boolean; google: boolean; naver: boolean };
    naverClientId?: string | undefined;
    emailDeliveryEnabled: boolean;
    storeMode: 'disabled' | 'sandbox' | 'live';
    stores: { ios: boolean; android: boolean };
    mockCoinPurchases: boolean;
}

export function buildFeatureConfig(input: FeatureConfigInput): FeatureConfig {
    const socialOn = input.socialAuthMode !== 'disabled';
    const providers = {
        apple: socialOn && input.socialProviders.apple,
        google: socialOn && input.socialProviders.google,
        naver: socialOn && input.socialProviders.naver,
    };
    return {
        socialAuth: {
            mode: input.socialAuthMode,
            providers,
            naverClientId:
                input.socialAuthMode === 'live' && providers.naver
                    ? (input.naverClientId ?? null)
                    : null,
        },
        emailVerification: {
            enabled: input.emailDeliveryEnabled,
            codeLength: emailVerificationPolicy.codeLength,
            resendCooldownSeconds: emailVerificationPolicy.resendCooldownSeconds,
            codeTtlSeconds: emailVerificationPolicy.codeTtlSeconds,
            maxAttempts: emailVerificationPolicy.maxAttempts,
        },
        purchases: {
            mode:
                input.storeMode !== 'disabled'
                    ? input.storeMode
                    : input.mockCoinPurchases
                      ? 'mock'
                      : 'disabled',
            stores:
                input.storeMode !== 'disabled' ? input.stores : { ios: false, android: false },
        },
    };
}

export const featureRoutes: FastifyPluginAsync<{ config: FeatureConfig }> = async (
    app,
    { config },
) => {
    app.get('/features', async (_request, reply) =>
        reply.header('cache-control', 'no-store').send(featureConfigSchema.parse(config)),
    );
};
