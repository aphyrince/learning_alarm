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
        return '인증번호가 올바르지 않거나 만료되었습니다. 다시 확인하거나 새 번호를 받아 주세요.';
    }
    if (status === 429 && code === 'TOO_MANY_CODE_ATTEMPTS') {
        return '인증번호를 너무 많이 틀렸습니다. 잠시(약 10분) 후 다시 시도해 주세요.';
    }
    if (status === 429) return '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.';
    if (status === 401) return '로그인이 필요합니다. 다시 로그인해 주세요.';
    return '인증에 실패했습니다. 서버 연결을 확인해 주세요.';
}

export function sendCodeErrorMessage(error: unknown): string {
    const { status, code } = (error ?? {}) as ErrorLike;
    if (isResendCooldown(error)) {
        return '인증번호를 이미 보냈습니다. 메일함을 확인하고, 잠시 후 다시 요청해 주세요.';
    }
    if (status === 503) return '지금은 인증 메일을 보낼 수 없습니다. 잠시 후 다시 시도해 주세요.';
    if (status === 429) return '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.';
    if (status === 409 && code === 'EMAIL_REQUIRED') return '계정에 등록된 이메일이 없습니다.';
    if (status === 401) return '로그인이 필요합니다. 다시 로그인해 주세요.';
    return '인증번호를 보내지 못했습니다. 서버 연결을 확인해 주세요.';
}
