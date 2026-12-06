import { z } from 'zod';
import { HttpError } from '../../lib/http-error.js';
import { generatedQuestionSchema } from './schemas-internal.js';

const generationResponseSchema = z
    .object({
        jobId: z.uuid(),
        question: generatedQuestionSchema,
        generationAttempts: z.number().int().min(1).max(2),
        providerUsage: z.array(
            z
                .object({
                    provider: z.enum(['openai', 'anthropic', 'gemini', 'mock']),
                    role: z.enum(['generator', 'validator']),
                    inputTokens: z.number().int().nonnegative(),
                    outputTokens: z.number().int().nonnegative(),
                })
                .strict(),
        ),
    })
    .strict();

export interface AiGenerationRequest {
    jobId: string;
    requestId: string;
    studyPrompt: string;
    difficulty: '쉬움' | '보통' | '어려움' | '커스텀';
    customDifficulty?: string;
    excludedQuestions?: string[];
}

export type AiGenerationResult = Omit<z.infer<typeof generationResponseSchema>, 'jobId'>;

export interface AiQuestionClient {
    generate(input: AiGenerationRequest): Promise<AiGenerationResult>;
}

interface AiQuestionClientOptions {
    baseUrl: string;
    serviceToken?: string;
    timeoutMs: number;
    fetchImpl?: typeof fetch;
}

export function createAiQuestionClient(options: AiQuestionClientOptions): AiQuestionClient {
    const fetchImpl = options.fetchImpl ?? fetch;
    const endpoint = new URL('/internal/v1/questions/generate', options.baseUrl);

    return {
        async generate(input) {
            if (!options.serviceToken) {
                throw new HttpError(
                    503,
                    'AI_SERVICE_AUTH_UNAVAILABLE',
                    'AI service authentication is not configured.',
                );
            }

            let response: Response;
            const timeoutSignal = AbortSignal.timeout(options.timeoutMs);
            try {
                response = await fetchImpl(endpoint, {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        'x-service-token': options.serviceToken,
                    },
                    body: JSON.stringify(input),
                    signal: timeoutSignal,
                });
            } catch (error) {
                if (timeoutSignal.aborted) {
                    throw new HttpError(504, 'AI_GENERATION_TIMEOUT', 'AI generation timed out.');
                }
                throw new HttpError(
                    503,
                    'AI_SERVICE_UNAVAILABLE',
                    'AI generation service is unavailable.',
                );
            }

            if (!response.ok) {
                if (response.status === 422) {
                    throw new HttpError(
                        422,
                        'QUESTION_VALIDATION_FAILED',
                        'Generated question did not pass validation.',
                    );
                }
                if (response.status === 504) {
                    throw new HttpError(504, 'AI_GENERATION_TIMEOUT', 'AI generation timed out.');
                }
                throw new HttpError(
                    503,
                    'AI_SERVICE_UNAVAILABLE',
                    'AI generation service is unavailable.',
                );
            }

            let body: unknown;
            try {
                body = await response.json();
            } catch {
                throw new HttpError(
                    502,
                    'AI_INVALID_RESPONSE',
                    'AI generation service returned an invalid response.',
                );
            }

            const result = generationResponseSchema.safeParse(body);
            if (!result.success || result.data.jobId !== input.jobId) {
                throw new HttpError(
                    502,
                    'AI_INVALID_RESPONSE',
                    'AI generation service returned an invalid response.',
                );
            }
            return {
                question: result.data.question,
                generationAttempts: result.data.generationAttempts,
                providerUsage: result.data.providerUsage,
            };
        },
    };
}
