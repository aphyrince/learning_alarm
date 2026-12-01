import { ProviderError, type ProviderName } from './provider.js';

export async function requestProviderJson(
    provider: ProviderName,
    url: string,
    init: Omit<RequestInit, 'signal'> & { signal?: AbortSignal | undefined },
    timeoutMs: number,
    fetchImpl: typeof fetch,
): Promise<unknown> {
    let response: Response;
    try {
        const timeoutSignal = AbortSignal.timeout(timeoutMs);
        const signal = init.signal
            ? AbortSignal.any([init.signal, timeoutSignal])
            : timeoutSignal;
        response = await fetchImpl(url, { ...init, signal });
    } catch (error) {
        if (
            error instanceof TypeError ||
            (error instanceof DOMException &&
                (error.name === 'AbortError' || error.name === 'TimeoutError'))
        ) {
            throw new ProviderError(provider, 'network_or_timeout', true);
        }
        throw error;
    }

    if (!response.ok) {
        const retryAfter = response.headers.get('retry-after');
        const retryAfterSeconds = retryAfter === null ? Number.NaN : Number(retryAfter);
        const retryAfterDate =
            retryAfter === null ? Number.NaN : Date.parse(retryAfter) - Date.now();
        const retryAfterMs = Number.isFinite(retryAfterSeconds)
            ? Math.max(0, retryAfterSeconds * 1000)
            : Number.isFinite(retryAfterDate)
              ? Math.max(0, retryAfterDate)
              : undefined;
        throw new ProviderError(
            provider,
            'upstream_http_error',
            response.status === 408 || response.status === 429 || response.status >= 500,
            response.status,
            retryAfterMs,
        );
    }

    try {
        return await response.json();
    } catch (error) {
        if (error instanceof SyntaxError) {
            throw new ProviderError(provider, 'invalid_json_response', false, response.status);
        }
        throw error;
    }
}
