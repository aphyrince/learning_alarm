// 서버 데이터는 항상 다시 가져와 최신 상태를 보여준다.
export const freshQuery = {
    staleTime: 0,
    refetchOnMount: 'always',
    retry: false,
} as const;
