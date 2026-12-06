import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { freshQuery } from '@/lib/storage/freshQuery';
import { getEmailStatus, sendVerificationCode, verifyEmailCode } from '../api/emailVerification';
import { userKeys } from '../queries/user.keys';

export function useEmailStatus(enabled = true) {
    return useQuery({
        queryKey: userKeys.emailStatus(),
        queryFn: getEmailStatus,
        enabled,
        ...freshQuery,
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
        onSuccess: () => queryClient.invalidateQueries({ queryKey: userKeys.emailStatus() }),
    });

    return { send, verify };
}
