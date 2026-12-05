import { createQ3bProviderGuard } from '../../integration-tests/q3b-provider-guard.js';
import { createOpenAIProvider } from '../../ai-question-api/dist/modules/providers/openai.js';
import { createAnthropicProvider } from '../../ai-question-api/dist/modules/providers/anthropic.js';
import { createGeminiProvider } from '../../ai-question-api/dist/modules/providers/gemini.js';
import { ProviderError } from '../../ai-question-api/dist/modules/providers/provider.js';
import { systemPrompt } from '../../ai-question-api/dist/modules/providers/prompt.js';
import {
    validateQuestion,
    validateReview,
} from '../../ai-question-api/dist/modules/generation/output-validation.js';
import { QuestionGenerationPipeline } from '../../ai-question-api/dist/modules/generation/pipeline.js';

export const models = {
    openai: 'gpt-6-luna',
    anthropic: 'claude-haiku-4-5-20251001',
    gemini: 'gemini-3.1-flash-lite',
};

export function createQ3cGenerationService(keys, transport, limits) {
    const guard = createQ3bProviderGuard(transport, limits);
    let candidate;
    const providerOptions = (name, maxOutputTokens) => ({
        apiKey: keys[name],
        model: models[name],
        timeoutMs: 60000,
        maxOutputTokens,
        fetchImpl: guard.fetchFor(name),
    });
    const openai = createOpenAIProvider({
        ...providerOptions('openai', 1024),
        generationSystemPrompt: `${systemPrompt} Provide exactly four selections.`,
    });
    const generator = {
        ...openai,
        async generate(input, signal, feedback) {
            const result = await openai.generate(input, signal, feedback);
            const diagnostics = {
                ...(result.metadata ?? { finishReason: 'unknown', contentTypes: [] }),
                usage: result.usage,
            };
            if (Buffer.byteLength(result.content, 'utf8') > 8192) {
                throw new ProviderError(
                    'openai',
                    'test_output_too_large',
                    false,
                    undefined,
                    undefined,
                    diagnostics,
                );
            }
            const parsed = validateQuestion(result.content, input);
            if (parsed.success && parsed.value.selections.length !== 4) {
                throw new ProviderError(
                    'openai',
                    'test_requires_four_selections',
                    false,
                    undefined,
                    undefined,
                    diagnostics,
                );
            }
            if (parsed.success) candidate = parsed.value;
            return result;
        },
    };
    const reviews = {};
    const captureReview = (provider) => ({
        ...provider,
        async complete(...args) {
            const result = await provider.complete(...args);
            const review = validateReview(result.content);
            reviews[provider.name] = review.success
                ? review.value
                : { failure: review.failure.type };
            return result;
        },
    });
    const validators = [
        captureReview(createAnthropicProvider(providerOptions('anthropic', 512))),
        captureReview(
            createGeminiProvider({
                ...providerOptions('gemini', 512),
                geminiThinkingLevel: 'minimal',
            }),
        ),
    ];
    const diagnostics = [];
    const pipeline = new QuestionGenerationPipeline({
        generator,
        validators,
        maxJobTokens: 10000,
        maxConcurrentProviderCalls: 2,
        jobTimeoutMs: 100000,
        maxGenerationAttempts: 1,
        maxProviderAttempts: 1,
        onDiagnostic: (event) => diagnostics.push(event),
    });
    let invoked = false;
    return {
        guard,
        reviews,
        diagnostics,
        get candidate() {
            return candidate;
        },
        service: {
            generate(input) {
                if (invoked) throw new Error('Only one generation job is allowed.');
                invoked = true;
                return pipeline.generate(input);
            },
        },
    };
}
