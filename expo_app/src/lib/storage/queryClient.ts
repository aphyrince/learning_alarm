import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            // 한 번 가져온 데이터는 계속 fresh 상태로 취급.
            staleTime: Infinity,

            // 캐시를 메모리에서 제거하지 않음.
            gcTime: Infinity,

            // 불필요한 자동 요청 방지.
            refetchOnMount: false,
            refetchOnWindowFocus: false,
            refetchOnReconnect: false,
        },
    },
});
