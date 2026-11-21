import { useMutation } from '@tanstack/react-query';
import { logout } from '../api/logout';
import { userKeys } from '../queries/user.keys';

export function useLogout() {
    return useMutation({
        mutationKey: userKeys.auth('logout'),
        mutationFn: logout,
        networkMode: 'always',
        retry: false,
        gcTime: 0,
    });
}
