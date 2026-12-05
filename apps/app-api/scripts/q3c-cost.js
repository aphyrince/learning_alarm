const pricesPerMillion = {
    'gpt-6-luna': { input: 0.1, output: 0.5 },
    'claude-haiku-4-5-20251001': { input: 1.0, output: 5.0 },
    'gemini-3.1-flash-lite': { input: 0.25, output: 1.5 },
};

export function estimateUsageCosts(calls, diagnostics, models) {
    const providers = {};
    for (const provider of ['openai', 'anthropic', 'gemini']) {
        const price = pricesPerMillion[models[provider]];
        const event = diagnostics.find(
            (item) =>
                item.type === 'provider_response' &&
                item.provider === provider &&
                Number.isSafeInteger(item.inputTokens) &&
                item.inputTokens >= 0 &&
                Number.isSafeInteger(item.outputTokens) &&
                item.outputTokens >= 0,
        );
        if (!calls[provider]) {
            providers[provider] = {
                model: models[provider],
                status: 'not_requested',
                estimatedUsd: null,
            };
        } else if (!event || !price) {
            providers[provider] = {
                model: models[provider],
                status: 'unknown',
                estimatedUsd: null,
            };
        } else {
            providers[provider] = {
                model: models[provider],
                status: 'usage_reported',
                inputTokens: event.inputTokens,
                outputTokens: event.outputTokens,
                ...(provider === 'gemini' ? { thinkingTokens: event.thinkingTokens ?? null } : {}),
                estimatedUsd:
                    (event.inputTokens * price.input + event.outputTokens * price.output) / 1000000,
            };
        }
    }
    const entries = Object.values(providers);
    return {
        providers,
        estimatedJobUsd: entries.some((entry) => entry.status === 'unknown')
            ? null
            : entries.reduce((sum, entry) => sum + (entry.estimatedUsd ?? 0), 0),
        actualBilledUsd: null,
    };
}
