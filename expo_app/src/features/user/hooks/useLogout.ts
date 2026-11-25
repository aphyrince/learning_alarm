import { useMutation, useQueryClient } from '@tanstack/react-query';
import { logout } from '../api/logout';
import { userKeys } from '../queries/user.keys';
import { sensitiveQueryKeys } from '@/lib/storage/sensitiveKeys';

export function useLogout() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationKey: userKeys.auth('logout'),
        mutationFn: logout,
        networkMode: 'always',
        retry: false,
        gcTime: 0,
        // 사용자 캐시는 세션 삭제 과정에서 정리되므로 나머지 개인 데이터만 지운다.
        onSettled: () => {
            for (const queryKey of sensitiveQueryKeys) {
                if (queryKey[0] !== userKeys.all[0]) queryClient.removeQueries({ queryKey });
            }
        },
    });
}
