import { createAnthropicProvider } from './anthropic.js';
import { createGeminiProvider } from './gemini.js';
import { createMockProvider } from './mock.js';
import { createOpenAIProvider } from './openai.js';
import type { ProviderConfig, QuestionProvider } from './provider.js';

export * from './provider.js';
export { createAnthropicProvider } from './anthropic.js';
export { createGeminiProvider } from './gemini.js';
export { createMockProvider } from './mock.js';
export { createOpenAIProvider } from './openai.js';

export function createProviders(config: ProviderConfig): QuestionProvider[] {
    if (config.AI_PROVIDER_MODE === 'mock') return [createMockProvider()];
    if (
        !config.OPENAI_API_KEY ||
        !config.ANTHROPIC_API_KEY ||
        !config.GOOGLE_AI_API_KEY
    ) {
        throw new Error('Live provider mode requires OpenAI, Anthropic, and Gemini API keys.');
    }
    const providers: QuestionProvider[] = [];
    providers.push(
        createOpenAIProvider({
            apiKey: config.OPENAI_API_KEY,
            model: config.OPENAI_MODEL,
            timeoutMs: config.AI_PROVIDER_TIMEOUT_MS,
            maxOutputTokens: config.AI_PROVIDER_MAX_OUTPUT_TOKENS,
        }),
        createAnthropicProvider({
            apiKey: config.ANTHROPIC_API_KEY,
            model: config.ANTHROPIC_MODEL,
            timeoutMs: config.AI_PROVIDER_TIMEOUT_MS,
            maxOutputTokens: config.AI_PROVIDER_MAX_OUTPUT_TOKENS,
        }),
        createGeminiProvider({
            apiKey: config.GOOGLE_AI_API_KEY,
            model: config.GEMINI_MODEL,
            timeoutMs: config.AI_PROVIDER_TIMEOUT_MS,
            maxOutputTokens: config.AI_PROVIDER_MAX_OUTPUT_TOKENS,
        }),
    );
    return providers;
}
