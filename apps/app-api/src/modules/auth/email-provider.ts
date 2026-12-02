export interface EmailMessage {
    to: string;
    purpose: 'verify' | 'reset';
    token: string;
}

export interface EmailProvider {
    send(message: EmailMessage): Promise<void>;
}

export function createMockEmailProvider(environment: 'development' | 'test' | 'production') {
    if (environment === 'production') {
        throw new Error('Mock email delivery cannot be enabled in production.');
    }
    const messages: EmailMessage[] = [];
    return {
        messages,
        async send(message: EmailMessage) {
            messages.push(message);
        },
    };
}
