const targets = {
    openai: {
        url: 'https://api.openai.com/v1/chat/completions',
        model: 'gpt-6-luna',
        maxOutputTokens: 1024,
    },
    anthropic: {
        url: 'https://api.anthropic.com/v1/messages',
        model: 'claude-haiku-4-5-20251001',
        maxOutputTokens: 512,
    },
    gemini: {
        url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent',
        model: 'gemini-3.1-flash-lite',
        maxOutputTokens: 512,
    },
};

const limitNames = {
    openai: 'Q3C_OPENAI_MAX_REQUEST_BYTES',
    anthropic: 'Q3C_ANTHROPIC_MAX_REQUEST_BYTES',
    gemini: 'Q3C_GEMINI_MAX_REQUEST_BYTES',
};

export function readRequestByteLimits(env) {
    const limits = {};
    const warnings = [];
    for (const [provider, name] of Object.entries(limitNames)) {
        const value = env[name];
        if (value === undefined) {
            limits[provider] = 8192;
        } else if (/^[1-9]\d*$/.test(value) && Number(value) <= 16384) {
            limits[provider] = Number(value);
        } else {
            limits[provider] = 8192;
            warnings.push(`${name} is invalid; using 8192 bytes.`);
        }
    }
    return { limits, warnings };
}

export function createQ3bProviderGuard(transport, limits = readRequestByteLimits({}).limits) {
    if (Object.keys(targets).some((name) =>
        !Number.isInteger(limits[name]) || limits[name] < 1 || limits[name] > 16384)) {
        throw new Error('Invalid provider request byte limit.');
    }
    const calls = { openai: 0, anthropic: 0, gemini: 0 };
    const observations = [];
    const fetchFor = (name) => async (url, init) => {
        const target = targets[name];
        if (!target || String(url) !== target.url || init?.method !== 'POST' ||
            typeof init.body !== 'string') {
            throw new Error('Rejected unexpected provider request.');
        }
        if (Buffer.byteLength(init.body, 'utf8') > limits[name]) {
            throw new Error('Provider request exceeds the byte limit.');
        }
        const body = JSON.parse(init.body);
        const model = name === 'gemini' ? target.model : body.model;
        const maxTokens = name === 'gemini' ? body.generationConfig?.maxOutputTokens
            : name === 'openai' ? body.max_completion_tokens : body.max_tokens;
        if (model !== target.model || maxTokens !== target.maxOutputTokens ||
            (name === 'openai' && (body.max_tokens !== undefined || body.reasoning_effort !== 'none')) ||
            (name === 'gemini' && body.generationConfig?.thinkingConfig?.thinkingLevel !== 'minimal') ||
            calls[name] !== 0 || calls.openai + calls.anthropic + calls.gemini >= 3) {
            throw new Error('Rejected provider request outside Q-3B limits.');
        }
        calls[name] += 1;
        const response = await transport(url, { ...init, redirect: 'error' });
        let payload;
        try {
            payload = JSON.parse(await response.clone().text());
        } catch (error) {
            if (!(error instanceof SyntaxError)) throw error;
            return response;
        }
        const rawUsage = name === 'gemini' ? payload?.usageMetadata : payload?.usage;
        const inputTokens = name === 'openai' ? rawUsage?.prompt_tokens
            : name === 'anthropic' ? rawUsage?.input_tokens : rawUsage?.promptTokenCount;
        const outputTokens = name === 'openai' ? rawUsage?.completion_tokens
            : name === 'anthropic' ? rawUsage?.output_tokens : rawUsage?.candidatesTokenCount;
        const thinkingTokens = rawUsage?.thoughtsTokenCount;
        const totalTokens = rawUsage?.totalTokenCount;
        const isCount = (value) => Number.isSafeInteger(value) && value >= 0;
        if (isCount(inputTokens) && isCount(outputTokens)) {
            let billedOutput = outputTokens;
            if (name === 'gemini') {
                if (isCount(totalTokens) && totalTokens >= inputTokens + outputTokens + (isCount(thinkingTokens) ? thinkingTokens : 0)) {
                    billedOutput = totalTokens - inputTokens;
                } else if (totalTokens === undefined && isCount(thinkingTokens)) {
                    billedOutput += thinkingTokens;
                } else {
                    return response;
                }
            }
            observations.push({
                type: 'provider_response', provider: name, inputTokens, outputTokens: billedOutput,
                ...(name === 'gemini' && isCount(thinkingTokens) ? { thinkingTokens } : {}),
            });
        }
        return response;
    };
    return {
        fetchFor,
        get calls() { return { ...calls }; },
        get observations() { return observations.map((event) => ({ ...event })); },
    };
}
