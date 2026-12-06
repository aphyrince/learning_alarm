import { useMutation } from '@tanstack/react-query';
import { socialLogin, type SocialLoginInput } from '../social/socialLogin';
import { userKeys } from '../queries/user.keys';

export function useSocialLogin() {
    return useMutation({
        mutationKey: userKeys.auth('socialLogin'),
        mutationFn: (input: SocialLoginInput) => socialLogin(input),
        networkMode: 'always',
        retry: false,
        gcTime: 0,
    });
}
