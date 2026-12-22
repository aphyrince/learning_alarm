import { queryOptions, useQuery } from '@tanstack/react-query';
import { fetchCurrentUser } from './user.fetch';
import { userKeys } from './user.keys';
import { freshness } from '@/lib/storage/freshQuery';

export function userQueryOptions() {
    return queryOptions({
        queryKey: userKeys.current(),
        queryFn: ({ signal }) => fetchCurrentUser(signal),
        // 화면마다 사용자 정보를 다시 요청하지 않는다. 앱을 켤 때와 로그인할 때 가져온다.
        staleTime: freshness.user,
        refetchOnMount: true,
        refetchOnReconnect: true,
        networkMode: 'offlineFirst',
        retry: false,
    });
}
