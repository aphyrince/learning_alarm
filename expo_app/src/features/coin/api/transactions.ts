import { authorizedRequest } from '@/lib/api/authorizedRequest';

export async function getTransactions() {
    const response = await authorizedRequest(
        (session) => `/coin-transactions?userId=${encodeURIComponent(session.userId)}`,
    );

    const result = await response.json();

    console.log(result);

    return result;
}
