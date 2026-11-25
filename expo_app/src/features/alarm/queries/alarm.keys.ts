export const alarmKeys = {
    all: ['alarm'] as const,
    // 사용자별로 키를 나눠 계정 전환 시 이전 사용자의 기록이 보이지 않게 한다.
    history: (userId: string) => [...alarmKeys.all, 'history', userId] as const,
    createHistory: () => [...alarmKeys.all, 'createHistory'] as const,
};
