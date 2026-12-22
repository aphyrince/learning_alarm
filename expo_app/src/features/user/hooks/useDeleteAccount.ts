import { useMutation, useQueryClient } from '@tanstack/react-query';
import { deleteAccount } from '../api/deleteAccount';
import { useUser } from './useUser';
import { removeRecords } from '@/features/question/records';
import { userKeys } from '../queries/user.keys';
import { sensitiveQueryKeys } from '@/lib/storage/sensitiveKeys';

export function useDeleteAccount() {
    const queryClient = useQueryClient();
    const userId = useUser().data?.id;

    return useMutation({
        mutationKey: userKeys.auth('deleteAccount'),
        mutationFn: deleteAccount,
        networkMode: 'always',
        retry: false,
        gcTime: 0,
        // 성공했을 때만 개인 데이터 캐시를 지운다. 사용자 캐시는 세션 삭제 과정에서 정리된다.
        onSuccess: async () => {
            for (const queryKey of sensitiveQueryKeys) {
                if (queryKey[0] !== userKeys.all[0]) queryClient.removeQueries({ queryKey });
            }
            if (userId) await removeRecords(userId).catch(console.error);
        },
    });
}
