export const userKeys = {
    all: ['user'] as const,
    current: () => [...userKeys.all, 'current'] as const,
    auth: (action: 'login' | 'signup' | 'logout' | 'deleteAccount' | 'socialLogin' | 'verifyEmail' | 'resetPassword') =>
        [...userKeys.all, 'auth', action] as const,
    emailStatus: () => [...userKeys.all, 'emailStatus'] as const,
};

export const userCacheStorageKey = 'user_profile';
