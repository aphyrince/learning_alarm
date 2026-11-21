import { useMutation } from '@tanstack/react-query';
import { login } from '../api/login';
import { userKeys } from '../queries/user.keys';

export interface LoginInput {
    name: string;
    password: string;
}

export function useLogin() {
    return useMutation({
        mutationKey: userKeys.auth('login'),
        mutationFn: ({ name, password }: LoginInput) => login(name, password),
        networkMode: 'always',
        retry: false,
        gcTime: 0,
    });
}
