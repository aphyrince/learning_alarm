import { t } from '@/lib/i18n';

interface ErrorLike {
    status?: unknown;
    code?: unknown;
}

export function sanitizeCode(input: string, length: number): string {
    return input.replace(/\D/g, '').slice(0, length);
}

export function isCodeComplete(code: string, length: number): boolean {
    return code.length === length && /^\d+$/.test(code);
}

// 다시 보낼 수 있을 때까지 남은 초. 이미 지났으면 0.
export function cooldownSecondsLeft(availableAtMs: number, nowMs: number): number {
    return Math.max(0, Math.ceil((availableAtMs - nowMs) / 1000));
}

export function formatCountdown(seconds: number): string {
    const minutes = Math.floor(seconds / 60);
    return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

export function isResendCooldown(error: unknown): boolean {
    const { status, code } = (error ?? {}) as ErrorLike;
    return status === 429 && code === 'RESEND_COOLDOWN';
}

export function verifyCodeErrorMessage(error: unknown): string {
    const { status, code } = (error ?? {}) as ErrorLike;
    if (status === 400 && code === 'INVALID_EMAIL_CODE') {
        return t('verify.codeInvalid');
    }
    if (status === 429 && code === 'TOO_MANY_CODE_ATTEMPTS') {
        return t('verify.tooManyAttempts');
    }
    if (status === 429) return t('common.tooManyRequests');
    if (status === 401) return t('common.loginRequired');
    return t('verify.failed');
}

export function sendCodeErrorMessage(error: unknown): string {
    const { status, code } = (error ?? {}) as ErrorLike;
    if (isResendCooldown(error)) {
        return t('verify.cooldown');
    }
    if (status === 503) return t('verify.mailDown');
    if (status === 429) return t('common.tooManyRequests');
    if (status === 409 && code === 'EMAIL_REQUIRED') return t('verify.emailRequired');
    if (status === 401) return t('common.loginRequired');
    return t('verify.codeSendFailed');
}
