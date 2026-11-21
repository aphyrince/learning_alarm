import { queryOptions, useQuery } from '@tanstack/react-query';
import { fetchCurrentUser } from './user.fetch';
import { userKeys } from './user.keys';

export function userQueryOptions() {
    return queryOptions({
        queryKey: userKeys.current(),
        queryFn: ({ signal }) => fetchCurrentUser(signal),
        staleTime: 0,
        refetchOnMount: 'always',
        refetchOnReconnect: true,
        networkMode: 'offlineFirst',
        retry: false,
    });
}
