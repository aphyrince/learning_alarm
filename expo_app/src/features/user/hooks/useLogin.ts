import { useMutation } from '@tanstack/react-query';
import { login } from '../api/login';
import { userKeys } from '../queries/user.keys';

export interface LoginInput {
    email: string;
    password: string;
}

export function useLogin() {
    return useMutation({
        mutationKey: userKeys.auth('login'),
        mutationFn: ({ email, password }: LoginInput) => login(email, password),
        networkMode: 'always',
        retry: false,
        gcTime: 0,
    });
}
