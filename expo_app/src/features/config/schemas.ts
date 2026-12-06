import { z } from 'zod';
import { parseWith } from '@/lib/api/schema';

const featuresSchema = z.object({
    socialAuth: z.object({
        mode: z.enum(['disabled', 'mock', 'live']),
        providers: z.object({ apple: z.boolean(), google: z.boolean(), naver: z.boolean() }),
        naverClientId: z.string().nullable(),
    }),
    emailVerification: z.object({
        enabled: z.boolean(),
        codeLength: z.number().int().min(4).max(10),
        resendCooldownSeconds: z.number().int().min(0),
        codeTtlSeconds: z.number().int().min(1),
        maxAttempts: z.number().int().min(1),
    }),
    purchases: z.object({ mode: z.enum(['disabled', 'mock', 'sandbox', 'live']) }),
});

export type Features = z.infer<typeof featuresSchema>;
export type SocialProvider = keyof Features['socialAuth']['providers'];

// 서버에 연결하지 못하거나 응답이 이상하면 모든 선택 기능을 끈 상태로 동작한다.
export const disabledFeatures: Features = {
    socialAuth: {
        mode: 'disabled',
        providers: { apple: false, google: false, naver: false },
        naverClientId: null,
    },
    emailVerification: {
        enabled: false,
        codeLength: 6,
        resendCooldownSeconds: 60,
        codeTtlSeconds: 600,
        maxAttempts: 5,
    },
    purchases: { mode: 'disabled' },
};

export const parseFeatures = parseWith(featuresSchema, '유효하지 않은 서버 기능 설정 응답입니다.');
