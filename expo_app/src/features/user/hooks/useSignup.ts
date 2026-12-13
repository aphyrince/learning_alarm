import { useMutation } from '@tanstack/react-query';
import { signup, verifySignupCode } from '../api/signup';
import { userKeys } from '../queries/user.keys';

export interface SignupInput {
    name: string;
    password: string;
    email: string;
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

export function useVerifySignupCode() {
    return useMutation({
        mutationKey: [...userKeys.auth('signup'), 'verify-code'],
        mutationFn: ({ email, code }: { email: string; code: string }) =>
            verifySignupCode(email, code),
        networkMode: 'always',
        retry: false,
        gcTime: 0,
    });
}
