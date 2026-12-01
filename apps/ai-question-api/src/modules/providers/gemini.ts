import { z } from 'zod';
import type { GenerateQuestionRequest } from '../generation/schemas.js';
import { requestProviderJson } from './request.js';
import { ProviderError, type ProviderOptions, type QuestionProvider } from './provider.js';
import { systemPrompt, userPrompt } from './prompt.js';

const responseSchema = z.object({
    candidates: z.array(
        z.object({
            content: z.object({
                parts: z.array(z.object({ text: z.string().optional() })),
            }),
        }),
    ),
    usageMetadata: z
        .object({
            promptTokenCount: z.number().int().nonnegative().optional(),
            candidatesTokenCount: z.number().int().nonnegative().optional(),
        })
        .optional(),
});

export function createGeminiProvider(options: ProviderOptions): QuestionProvider {
    const fetchImpl = options.fetchImpl ?? fetch;
    const complete: QuestionProvider['complete'] = async (
        prompt,
        userContent,
        signal,
    ) => {
        const response = await requestProviderJson(
            'gemini',
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(options.model)}:generateContent`,
            {
                method: 'POST',
                headers: {
                    'x-goog-api-key': options.apiKey,
                    'content-type': 'application/json',
                },
                body: JSON.stringify({
                    systemInstruction: { parts: [{ text: prompt }] },
                    contents: [{ role: 'user', parts: [{ text: userContent }] }],
                    generationConfig: {
                        maxOutputTokens: options.maxOutputTokens,
                        temperature: 0.3,
                        responseMimeType: 'application/json',
                    },
                }),
                signal,
            },
            options.timeoutMs,
            fetchImpl,
        );
        const parsed = responseSchema.safeParse(response);
        if (!parsed.success) {
            throw new ProviderError('gemini', 'invalid_response_shape', false);
        }
        const content = parsed.data.candidates[0]?.content.parts
            .map((part) => part.text ?? '')
            .join('');
        if (!content) throw new ProviderError('gemini', 'empty_response', false);
        const inputTokens = parsed.data.usageMetadata?.promptTokenCount;
        const outputTokens = parsed.data.usageMetadata?.candidatesTokenCount;
        if (inputTokens === undefined || outputTokens === undefined) {
            throw new ProviderError('gemini', 'usage_unavailable', false);
        }
        return {
            content,
            usage: { inputTokens, outputTokens },
        };
    };
    return {
        name: 'gemini',
        complete,
        generate(input, signal, feedback) {
            return complete(systemPrompt, userPrompt(input, feedback), signal);
        },
    };
}
