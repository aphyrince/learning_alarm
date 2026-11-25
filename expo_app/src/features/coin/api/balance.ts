import { authorizedRequest } from '@/lib/api/authorizedRequest';

export async function getBalance() {
    const response = await authorizedRequest(
        (session) => `/coin-account?userId=${encodeURIComponent(session.userId)}`,
    );

    const result = await response.json();

    return result.balance;
}
