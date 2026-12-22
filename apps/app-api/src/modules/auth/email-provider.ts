import nodemailer from 'nodemailer';

export interface EmailMessage {
    to: string;
    purpose: 'verify' | 'reset';
    token: string;
    // Six-digit code typed into the app.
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
    if (message.code) {
        return {
            subject: '[배움알람] 비밀번호 재설정 인증번호',
            text: `인증번호는 ${message.code} 입니다.\n10분 안에 앱에서 입력하고 새 비밀번호를 설정해 주세요. 본인이 요청하지 않았다면 이 메일을 무시해 주세요.`,
        };
    }
    return {
        subject: '[배움알람] 비밀번호 재설정',
        text: `비밀번호 재설정 코드: ${message.token}\n30분 안에 사용해 주세요. 본인이 요청하지 않았다면 이 메일을 무시해 주세요.`,
    };
}

export interface SmtpEmailOptions {
    host: string;
    port: number;
    user: string;
    password: string;
    // Sender shown to the recipient. Gmail rewrites it to the authenticated account.
    from: string;
    timeoutMs?: number;
    // Injected in tests instead of opening a real SMTP connection.
    sendMail?: (mail: { from: string; to: string; subject: string; text: string }) => Promise<unknown>;
}

// Sends mail through any SMTP server, e.g. Gmail with an app password, so no paid email API is needed.
export function createSmtpEmailProvider(options: SmtpEmailOptions): EmailProvider {
    if (!options.host.trim() || !options.user.trim() || !options.password.trim() || !options.from.trim()) {
        throw new Error('SMTP host, user, password and sender address are required.');
    }
    const timeout = options.timeoutMs ?? 10_000;
    const sendMail =
        options.sendMail ??
        (() => {
            const transport = nodemailer.createTransport({
                host: options.host,
                port: options.port,
                // Port 465 uses implicit TLS; other ports upgrade with STARTTLS.
                secure: options.port === 465,
                requireTLS: options.port !== 465,
                auth: { user: options.user, pass: options.password },
                connectionTimeout: timeout,
                greetingTimeout: timeout,
                socketTimeout: timeout,
            });
            return (mail: { from: string; to: string; subject: string; text: string }) =>
                transport.sendMail(mail);
        })();
    return {
        async send(message) {
            const { subject, text } = renderEmail(message);
            try {
                await sendMail({ from: options.from, to: message.to, subject, text });
            } catch {
                throw new Error('Email provider rejected the message.');
            }
        },
    };
}
