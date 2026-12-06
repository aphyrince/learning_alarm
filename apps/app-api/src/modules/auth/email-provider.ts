export interface EmailMessage {
    to: string;
    purpose: 'verify' | 'reset';
    token: string;
    // Six-digit code typed into the app; present for verification messages.
    code?: string;
}

export interface EmailProvider {
    send(message: EmailMessage): Promise<void>;
}

const maxCapturedMessages = 100;

export function createMockEmailProvider(
    environment: 'development' | 'test' | 'production',
    onMessage?: (message: EmailMessage) => void,
) {
    if (environment === 'production') {
        throw new Error('Mock email delivery cannot be enabled in production.');
    }
    const messages: EmailMessage[] = [];
    return {
        messages,
        async send(message: EmailMessage) {
            messages.push(message);
            if (messages.length > maxCapturedMessages) messages.shift();
            onMessage?.(message);
        },
    };
}

export function renderEmail(message: EmailMessage): { subject: string; text: string } {
    if (message.purpose === 'verify' && message.code) {
        return {
            subject: '[배움알람] 이메일 인증번호',
            text: `인증번호는 ${message.code} 입니다.\n10분 안에 앱에서 입력해 주세요. 본인이 요청하지 않았다면 이 메일을 무시해 주세요.`,
        };
    }
    if (message.purpose === 'verify') {
        return {
            subject: '[배움알람] 이메일 인증',
            text: `인증 코드: ${message.token}\n본인이 요청하지 않았다면 이 메일을 무시해 주세요.`,
        };
    }
    return {
        subject: '[배움알람] 비밀번호 재설정',
        text: `비밀번호 재설정 코드: ${message.token}\n30분 안에 사용해 주세요. 본인이 요청하지 않았다면 이 메일을 무시해 주세요.`,
    };
}

// Sends mail through the Resend HTTP API so no extra dependency is needed.
export function createResendEmailProvider(options: {
    apiKey: string;
    from: string;
    fetch?: typeof fetch;
    timeoutMs?: number;
}): EmailProvider {
    if (!options.apiKey.trim() || !options.from.trim()) {
        throw new Error('Resend API key and sender address are required.');
    }
    const fetcher = options.fetch ?? fetch;
    return {
        async send(message) {
            const { subject, text } = renderEmail(message);
            const response = await fetcher('https://api.resend.com/emails', {
                method: 'POST',
                headers: {
                    authorization: `Bearer ${options.apiKey}`,
                    'content-type': 'application/json',
                },
                body: JSON.stringify({ from: options.from, to: [message.to], subject, text }),
                signal: AbortSignal.timeout(options.timeoutMs ?? 8000),
            });
            if (!response.ok) throw new Error('Email provider rejected the message.');
        },
    };
}
