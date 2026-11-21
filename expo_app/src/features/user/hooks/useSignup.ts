import { useMutation } from '@tanstack/react-query';
import { signup } from '../api/signup';
import { userKeys } from '../queries/user.keys';

export interface SignupInput {
    name: string;
    password: string;
    email?: string;
}

export function useSignup() {
    return useMutation({
        mutationKey: userKeys.auth('signup'),
        mutationFn: ({ name, password, email }: SignupInput) => signup(name, password, email),
        networkMode: 'always',
        retry: false,
        gcTime: 0,
    });
}
