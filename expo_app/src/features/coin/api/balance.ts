import { authorizedRequest } from '@/lib/api/authorizedRequest';
import { parseCoinAccount } from './schemas';

export async function getBalance() {
    const response = await authorizedRequest(
        (session) => `/coin-account?userId=${encodeURIComponent(session.userId)}`,
    );

    return parseCoinAccount(await response.json()).balance;
}
