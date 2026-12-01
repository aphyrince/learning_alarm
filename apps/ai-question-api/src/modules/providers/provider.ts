import type { GenerateQuestionRequest } from '../generation/schemas.js';

export type ProviderName = 'openai' | 'anthropic' | 'gemini' | 'mock';

export interface ProviderUsage {
    inputTokens: number;
    outputTokens: number;
}

export interface ProviderResult {
    content: string;
    usage: ProviderUsage;
}

export interface QuestionProvider {
    name: ProviderName;
    complete(
        systemPrompt: string,
        userPrompt: string,
        signal?: AbortSignal,
    ): Promise<ProviderResult>;
    generate(
        input: GenerateQuestionRequest,
        signal?: AbortSignal,
        feedback?: string[],
    ): Promise<ProviderResult>;
}

export class ProviderError extends Error {
    constructor(
        readonly provider: ProviderName,
        readonly code: string,
        readonly retryable: boolean,
        readonly statusCode?: number,
        readonly retryAfterMs?: number,
    ) {
        super(`Provider ${provider} request failed.`);
        this.name = 'ProviderError';
    }
}

export interface ProviderOptions {
    apiKey: string;
    model: string;
    timeoutMs: number;
    maxOutputTokens: number;
    fetchImpl?: typeof fetch;
}

export interface ProviderConfig {
    AI_PROVIDER_MODE: 'mock' | 'live';
    QUESTION_GENERATOR_PROVIDER?: 'openai' | 'anthropic' | 'gemini';
    OPENAI_API_KEY?: string | undefined;
    ANTHROPIC_API_KEY?: string | undefined;
    GOOGLE_AI_API_KEY?: string | undefined;
    OPENAI_MODEL: string;
    ANTHROPIC_MODEL: string;
    GEMINI_MODEL: string;
    AI_PROVIDER_TIMEOUT_MS: number;
    AI_PROVIDER_MAX_OUTPUT_TOKENS: number;
}
