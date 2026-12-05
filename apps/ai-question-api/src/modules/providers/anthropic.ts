import { z } from 'zod';
import type { GenerateQuestionRequest } from '../generation/schemas.js';
import { requestProviderJson } from './request.js';
import { ProviderError, type ProviderOptions, type QuestionProvider } from './provider.js';
import { systemPrompt, userPrompt } from './prompt.js';
import { questionOutputSchema, reviewOutputSchema } from './output-schema.js';

const responseSchema = z.object({
    content: z.array(z.object({ type: z.string(), text: z.string().optional() })),
    stop_reason: z.enum([
        'end_turn',
        'max_tokens',
        'stop_sequence',
        'tool_use',
        'pause_turn',
        'refusal',
        'model_context_window_exceeded',
    ]),
    usage: z
        .object({
            input_tokens: z.number().int().nonnegative().optional(),
            output_tokens: z.number().int().nonnegative().optional(),
        })
        .optional(),
});

export function createAnthropicProvider(options: ProviderOptions): QuestionProvider {
    const fetchImpl = options.fetchImpl ?? fetch;
    const complete = async (
        prompt: string,
        userContent: string,
        signal: AbortSignal | undefined,
        schema: unknown,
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
                    output_config: { format: { type: 'json_schema', schema } },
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
        const inputTokens = parsed.data.usage?.input_tokens;
        const outputTokens = parsed.data.usage?.output_tokens;
        if (inputTokens === undefined || outputTokens === undefined) {
            throw new ProviderError('anthropic', 'usage_unavailable', false);
        }
        const usage = { inputTokens, outputTokens };
        const metadata = {
            finishReason: parsed.data.stop_reason,
            contentTypes: parsed.data.content.map((block) =>
                block.type === 'text' ? 'text' : block.type === 'thinking' ? 'thinking' : 'other',
            ),
        };
        if (parsed.data.stop_reason !== 'end_turn') {
            throw new ProviderError(
                'anthropic',
                'incomplete_response',
                false,
                undefined,
                undefined,
                { ...metadata, usage },
            );
        }
        const content = parsed.data.content.find((block) => block.type === 'text')?.text;
        if (!content)
            throw new ProviderError('anthropic', 'empty_response', false, undefined, undefined, {
                ...metadata,
                usage,
            });
        return {
            content,
            usage,
            metadata,
        };
    };
    return {
        name: 'anthropic',
        complete(prompt, userContent, signal) {
            return complete(prompt, userContent, signal, reviewOutputSchema);
        },
        generate(input, signal, feedback) {
            return complete(
                systemPrompt,
                userPrompt(input, feedback),
                signal,
                questionOutputSchema,
            );
        },
    };
}
