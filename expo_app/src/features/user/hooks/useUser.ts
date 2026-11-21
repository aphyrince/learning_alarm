import { useQuery } from '@tanstack/react-query';
import { userQueryOptions } from '../queries/user.queries';

export function useUser() {
    return useQuery(userQueryOptions());
}
