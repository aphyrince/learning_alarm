import { authorizedRequest } from '@/lib/api/authorizedRequest';
import { parseTransactions } from './schemas';

export async function getTransactions() {
    const response = await authorizedRequest(
        (session) => `/coin-transactions?userId=${encodeURIComponent(session.userId)}`,
    );

    return parseTransactions(await response.json());
}
