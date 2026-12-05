import { z } from 'zod';
import type { GenerateQuestionRequest } from '../generation/schemas.js';
import { requestProviderJson } from './request.js';
import { ProviderError, type ProviderOptions, type QuestionProvider } from './provider.js';
import { systemPrompt, userPrompt } from './prompt.js';
import { questionOutputSchema, reviewOutputSchema } from './output-schema.js';

const responseSchema = z.object({
    candidates: z.array(
        z.object({
            finishReason: z.string(),
            content: z
                .object({
                    parts: z.array(
                        z.object({ text: z.string().optional(), thought: z.boolean().optional() }),
                    ),
                })
                .optional(),
        }),
    ),
    usageMetadata: z
        .object({
            promptTokenCount: z.number().int().nonnegative().optional(),
            candidatesTokenCount: z.number().int().nonnegative().optional(),
            thoughtsTokenCount: z.number().int().nonnegative().optional(),
            totalTokenCount: z.number().int().nonnegative().optional(),
        })
        .optional(),
});

export function createGeminiProvider(options: ProviderOptions): QuestionProvider {
    const fetchImpl = options.fetchImpl ?? fetch;
    const complete = async (
        prompt: string,
        userContent: string,
        signal: AbortSignal | undefined,
        schema: unknown,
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
                        responseJsonSchema: schema,
                        ...(options.geminiThinkingLevel
                            ? { thinkingConfig: { thinkingLevel: options.geminiThinkingLevel } }
                            : {}),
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
        const candidate = parsed.data.candidates[0];
        if (!candidate) throw new ProviderError('gemini', 'empty_response', false);
        const knownReasons = [
            'STOP',
            'MAX_TOKENS',
            'SAFETY',
            'RECITATION',
            'LANGUAGE',
            'OTHER',
            'BLOCKLIST',
            'PROHIBITED_CONTENT',
            'SPII',
            'MALFORMED_FUNCTION_CALL',
            'UNEXPECTED_TOOL_CALL',
            'MALFORMED_RESPONSE',
        ];
        const metadata = {
            finishReason: knownReasons.includes(candidate.finishReason)
                ? candidate.finishReason
                : 'OTHER',
            contentTypes: (candidate.content?.parts ?? []).map((part) =>
                part.thought ? 'thinking' : part.text ? 'text' : 'other',
            ),
        };
        const inputTokens = parsed.data.usageMetadata?.promptTokenCount;
        const candidateTokens = parsed.data.usageMetadata?.candidatesTokenCount;
        const thinkingTokens = parsed.data.usageMetadata?.thoughtsTokenCount;
        const totalTokens = parsed.data.usageMetadata?.totalTokenCount;
        if (
            inputTokens === undefined ||
            candidateTokens === undefined ||
            (totalTokens === undefined && thinkingTokens === undefined) ||
            (totalTokens !== undefined &&
                totalTokens < inputTokens + candidateTokens + (thinkingTokens ?? 0))
        ) {
            throw new ProviderError(
                'gemini',
                'usage_unavailable',
                false,
                undefined,
                undefined,
                metadata,
            );
        }
        const usage = {
            inputTokens,
            outputTokens:
                totalTokens === undefined
                    ? candidateTokens + (thinkingTokens ?? 0)
                    : totalTokens - inputTokens,
            ...(thinkingTokens === undefined ? {} : { thinkingTokens }),
        };
        if (candidate.finishReason !== 'STOP') {
            throw new ProviderError('gemini', 'incomplete_response', false, undefined, undefined, {
                ...metadata,
                usage,
            });
        }
        const content = (candidate.content?.parts ?? [])
            .filter((part) => !part.thought)
            .map((part) => part.text ?? '')
            .join('');
        if (!content)
            throw new ProviderError('gemini', 'empty_response', false, undefined, undefined, {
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
        name: 'gemini',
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
