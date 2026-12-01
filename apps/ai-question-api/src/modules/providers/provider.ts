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
    generate(input: GenerateQuestionRequest, signal?: AbortSignal): Promise<ProviderResult>;
}

export class ProviderError extends Error {
    constructor(
        readonly provider: ProviderName,
        readonly code: string,
        readonly retryable: boolean,
        readonly statusCode?: number,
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
    OPENAI_API_KEY?: string;
    ANTHROPIC_API_KEY?: string;
    GOOGLE_AI_API_KEY?: string;
    OPENAI_MODEL: string;
    ANTHROPIC_MODEL: string;
    GEMINI_MODEL: string;
    AI_PROVIDER_TIMEOUT_MS: number;
    AI_PROVIDER_MAX_OUTPUT_TOKENS: number;
}
