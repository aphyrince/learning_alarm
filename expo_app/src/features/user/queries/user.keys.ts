export const userKeys = {
    all: ['user'] as const,
    current: () => [...userKeys.all, 'current'] as const,
    auth: (action: 'login' | 'signup' | 'logout') => [...userKeys.all, 'auth', action] as const,
};

export const userCacheStorageKey = 'user_profile';
