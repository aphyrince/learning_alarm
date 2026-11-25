import { authorizedRequest } from '@/lib/api/authorizedRequest';

export async function getPayments() {
    const response = await authorizedRequest(
        (session) => `/payments?userId=${encodeURIComponent(session.userId)}`,
    );

    const result = await response.json();

    console.log(result);

    return result;
}
