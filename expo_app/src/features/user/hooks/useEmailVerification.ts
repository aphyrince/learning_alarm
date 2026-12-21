import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { cachedQuery, freshness } from '@/lib/storage/freshQuery';
import {
    getEmailStatus,
    sendVerificationCode,
    verifyEmailCode,
    type EmailStatus,
} from '../api/emailVerification';
import { userKeys } from '../queries/user.keys';

export function useEmailStatus(enabled = true) {
    return useQuery({
        queryKey: userKeys.emailStatus(),
        queryFn: getEmailStatus,
        enabled,
        // 인증 여부는 이 앱에서 인증할 때만 바뀌므로 한 번 받은 값을 계속 쓴다. 로그아웃하면 지워진다.
        ...cachedQuery(freshness.immutable),
    });
}

export function useEmailVerification() {
    const queryClient = useQueryClient();

    const send = useMutation({
        mutationKey: userKeys.auth('verifyEmail'),
        mutationFn: sendVerificationCode,
        networkMode: 'always',
        retry: false,
        gcTime: 0,
    });
    const verify = useMutation({
        mutationKey: [...userKeys.auth('verifyEmail'), 'code'],
        mutationFn: verifyEmailCode,
        networkMode: 'always',
        retry: false,
        gcTime: 0,
        onSuccess: () => {
            queryClient.setQueryData<EmailStatus>(userKeys.emailStatus(), (status) =>
                status ? { ...status, verified: true } : status,
            );
            void queryClient.invalidateQueries({ queryKey: userKeys.emailStatus() });
        },
    });

    return { send, verify };
}
