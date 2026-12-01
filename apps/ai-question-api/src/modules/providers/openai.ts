import { z } from 'zod';
import type { GenerateQuestionRequest } from '../generation/schemas.js';
import { requestProviderJson } from './request.js';
import { ProviderError, type ProviderOptions, type QuestionProvider } from './provider.js';
import { systemPrompt, userPrompt } from './prompt.js';

const responseSchema = z.object({
    choices: z.array(
        z.object({
            message: z.object({ content: z.string().nullable() }),
        }),
    ),
    usage: z
        .object({
            prompt_tokens: z.number().int().nonnegative().optional(),
            completion_tokens: z.number().int().nonnegative().optional(),
        })
        .optional(),
});

export function createOpenAIProvider(options: ProviderOptions): QuestionProvider {
    const fetchImpl = options.fetchImpl ?? fetch;
    return {
        name: 'openai',
        async generate(input: GenerateQuestionRequest, signal?: AbortSignal) {
            const response = await requestProviderJson(
                'openai',
                'https://api.openai.com/v1/chat/completions',
                {
                    method: 'POST',
                    headers: {
                        authorization: `Bearer ${options.apiKey}`,
                        'content-type': 'application/json',
                    },
                    body: JSON.stringify({
                        model: options.model,
                        temperature: 0.3,
                        max_tokens: options.maxOutputTokens,
                        response_format: { type: 'json_object' },
                        messages: [
                            { role: 'system', content: systemPrompt },
                            { role: 'user', content: userPrompt(input) },
                        ],
                    }),
                    signal,
                },
                options.timeoutMs,
                fetchImpl,
            );
            const parsed = responseSchema.safeParse(response);
            if (!parsed.success) {
                throw new ProviderError('openai', 'invalid_response_shape', false);
            }
            const content = parsed.data.choices[0]?.message.content;
            if (!content) throw new ProviderError('openai', 'empty_response', false);
            return {
                content,
                usage: {
                    inputTokens: parsed.data.usage?.prompt_tokens ?? 0,
                    outputTokens: parsed.data.usage?.completion_tokens ?? 0,
                },
            };
        },
    };
}
