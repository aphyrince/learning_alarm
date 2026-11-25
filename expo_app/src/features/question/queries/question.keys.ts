export const questionKeys = {
    all: ['question'] as const,
    list: () => [...questionKeys.all, 'list'] as const,
    detail: (id: string) => [...questionKeys.all, 'detail', id] as const,
};

// 풀이 기록은 개인 정보라 문제와 루트 키를 분리해 저장 대상에서 제외한다.
export const attemptKeys = {
    all: ['questionAttempt'] as const,
    list: (userId: string) => [...attemptKeys.all, 'list', userId] as const,
    create: () => [...attemptKeys.all, 'create'] as const,
};
