import { useMutation } from '@tanstack/react-query';
import { requestPasswordReset, resetPassword } from '../api/passwordReset';
import { userKeys } from '../queries/user.keys';

const options = { networkMode: 'always', retry: false, gcTime: 0 } as const;

export function usePasswordReset() {
    const send = useMutation({
        mutationKey: [...userKeys.auth('resetPassword'), 'request'],
        mutationFn: requestPasswordReset,
        ...options,
    });
    const reset = useMutation({
        mutationKey: userKeys.auth('resetPassword'),
        mutationFn: resetPassword,
        ...options,
    });

    return { send, reset };
}
