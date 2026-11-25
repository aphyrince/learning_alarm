// 사용자별로 키를 나눠 계정 전환 시 이전 사용자의 데이터가 보이지 않게 한다.
export const coinKeys = {
    all: ['coin'] as const,
    products: () => [...coinKeys.all, 'products'] as const,
    user: (userId: string) => [...coinKeys.all, 'user', userId] as const,
    balance: (userId: string) => [...coinKeys.user(userId), 'balance'] as const,
    transactions: (userId: string) => [...coinKeys.user(userId), 'transactions'] as const,
    payments: (userId: string) => [...coinKeys.user(userId), 'payments'] as const,
    purchase: () => [...coinKeys.all, 'purchase'] as const,
    spend: () => [...coinKeys.all, 'spend'] as const,
};
