export const inboxKeys = {
    all: ['inbox'] as const,
    messages: (userId: string) => [...inboxKeys.all, 'messages', userId] as const,
};
