import { z } from 'zod';
import type { GenerateQuestionRequest } from '../generation/schemas.js';
import { requestProviderJson } from './request.js';
import { ProviderError, type ProviderOptions, type QuestionProvider } from './provider.js';
import { systemPrompt, userPrompt } from './prompt.js';

const responseSchema = z.object({
    content: z.array(z.object({ type: z.string(), text: z.string().optional() })),
    usage: z
        .object({
            input_tokens: z.number().int().nonnegative().optional(),
            output_tokens: z.number().int().nonnegative().optional(),
        })
        .optional(),
});

export function createAnthropicProvider(options: ProviderOptions): QuestionProvider {
    const fetchImpl = options.fetchImpl ?? fetch;
    const complete: QuestionProvider['complete'] = async (
        prompt,
        userContent,
        signal,
    ) => {
        const response = await requestProviderJson(
            'anthropic',
            'https://api.anthropic.com/v1/messages',
            {
                method: 'POST',
                headers: {
                    'x-api-key': options.apiKey,
                    'anthropic-version': '2023-06-01',
                    'content-type': 'application/json',
                },
                body: JSON.stringify({
                    model: options.model,
                    max_tokens: options.maxOutputTokens,
                    temperature: 0.3,
                    system: prompt,
                    messages: [{ role: 'user', content: userContent }],
                }),
                signal,
            },
            options.timeoutMs,
            fetchImpl,
        );
        const parsed = responseSchema.safeParse(response);
        if (!parsed.success) {
            throw new ProviderError('anthropic', 'invalid_response_shape', false);
        }
        const content = parsed.data.content.find((block) => block.type === 'text')?.text;
        if (!content) throw new ProviderError('anthropic', 'empty_response', false);
        const inputTokens = parsed.data.usage?.input_tokens;
        const outputTokens = parsed.data.usage?.output_tokens;
        if (inputTokens === undefined || outputTokens === undefined) {
            throw new ProviderError('anthropic', 'usage_unavailable', false);
        }
        return {
            content,
            usage: { inputTokens, outputTokens },
        };
    };
    return {
        name: 'anthropic',
        complete,
        generate(input, signal, feedback) {
            return complete(systemPrompt, userPrompt(input, feedback), signal);
        },
    };
}
