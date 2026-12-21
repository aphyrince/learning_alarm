// 서버 데이터를 언제 다시 가져올지 정한다. 화면을 열 때마다 요청하지 않도록 데이터별로 신선한 시간을 둔다.
// 새로고침(당겨서 새로 고침)이나 변경 뒤 무효화는 이 시간과 관계없이 바로 다시 가져온다.

const MINUTE = 60 * 1000;

// 마운트할 때 오래된 데이터만 다시 가져온다.
export const cachedQuery = (staleTime: number) =>
    ({
        staleTime,
        refetchOnMount: true,
        retry: false,
    }) as const;

export const freshness = {
    // 앱이 바꾸는 즉시 무효화하므로 짧게 둔다. 서버 쪽 환불처럼 앱 밖에서 생기는 변화만 이 시간 뒤 반영된다.
    balance: 30 * 1000,
    transactions: MINUTE,
    preparation: 30 * 1000,
    user: 5 * MINUTE,
    attempts: 5 * MINUTE,
    history: 5 * MINUTE,
    questions: 5 * MINUTE,
    notices: 10 * MINUTE,
    features: 10 * MINUTE,
    products: 60 * MINUTE,
    // 한 번 만든 문제나 인증 완료 여부처럼 앱이 직접 바꿀 때만 달라지는 데이터.
    immutable: Infinity,
} as const;
