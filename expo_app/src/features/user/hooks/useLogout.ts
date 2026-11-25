import { useMutation, useQueryClient } from '@tanstack/react-query';
import { logout } from '../api/logout';
import { userKeys } from '../queries/user.keys';
import { coinKeys } from '@/features/coin/queries/coin.keys';

export function useLogout() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationKey: userKeys.auth('logout'),
        mutationFn: logout,
        networkMode: 'always',
        retry: false,
        gcTime: 0,
        onSettled: () => queryClient.removeQueries({ queryKey: coinKeys.all }),
    });
}
