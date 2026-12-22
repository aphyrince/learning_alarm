// 예전 버전이 문제 목록과 상세를 저장하던 키. 푼 적 없는 문제까지 남아 있어 저장된 캐시에서 지운다.
export const questionKeys = {
    all: ['question'] as const,
};

export const attemptKeys = {
    all: ['questionAttempt'] as const,
    list: (userId: string) => [...attemptKeys.all, 'list', userId] as const,
    create: () => [...attemptKeys.all, 'create'] as const,
};
