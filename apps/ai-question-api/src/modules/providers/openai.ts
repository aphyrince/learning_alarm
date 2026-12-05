import { z } from 'zod';
import type { GenerateQuestionRequest } from '../generation/schemas.js';
import { requestProviderJson } from './request.js';
import { ProviderError, type ProviderOptions, type QuestionProvider } from './provider.js';
import { systemPrompt, userPrompt } from './prompt.js';
import { questionOutputSchema, reviewOutputSchema } from './output-schema.js';

const responseSchema = z.object({
    choices: z.array(
        z.object({
            message: z.object({
                content: z.string().nullable().optional(),
                refusal: z.string().nullable().optional(),
            }),
            finish_reason: z.string().nullable().optional(),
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
    const complete = async (
        prompt: string,
        userContent: string,
        signal: AbortSignal | undefined,
        schema: unknown,
        schemaName: string,
    ) => {
        const luna = options.model === 'gpt-6-luna';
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
                    ...(luna
                        ? {
                              max_completion_tokens: options.maxOutputTokens,
                              reasoning_effort: 'none',
                              response_format: {
                                  type: 'json_schema',
                                  json_schema: { name: schemaName, strict: true, schema },
                              },
                          }
                        : {
                              temperature: 0.3,
                              max_tokens: options.maxOutputTokens,
                              response_format: { type: 'json_object' },
                          }),
                    messages: [
                        { role: 'system', content: prompt },
                        { role: 'user', content: userContent },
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
        const inputTokens = parsed.data.usage?.prompt_tokens;
        const outputTokens = parsed.data.usage?.completion_tokens;
        if (inputTokens === undefined || outputTokens === undefined) {
            throw new ProviderError('openai', 'usage_unavailable', false);
        }
        const usage = { inputTokens, outputTokens };
        const choice = parsed.data.choices[0];
        const finishReason = choice?.finish_reason;
        const metadata = {
            finishReason:
                finishReason &&
                ['stop', 'length', 'content_filter', 'tool_calls', 'function_call'].includes(
                    finishReason,
                )
                    ? finishReason
                    : 'unknown',
            contentTypes: [
                choice?.message.refusal ? 'refusal' : choice?.message.content ? 'text' : 'other',
            ],
        };
        if (finishReason && finishReason !== 'stop') {
            throw new ProviderError('openai', 'incomplete_response', false, undefined, undefined, {
                ...metadata,
                usage,
            });
        }
        if (!choice?.message.content || choice.message.refusal) {
            throw new ProviderError('openai', 'empty_response', false, undefined, undefined, {
                ...metadata,
                usage,
            });
        }
        return { content: choice.message.content, usage, metadata };
    };
    return {
        name: 'openai',
        complete(prompt, content, signal) {
            return complete(prompt, content, signal, reviewOutputSchema, 'question_review');
        },
        generate(input, signal, feedback) {
            return complete(
                options.generationSystemPrompt ?? systemPrompt,
                userPrompt(input, feedback),
                signal,
                questionOutputSchema,
                'question',
            );
        },
    };
}
