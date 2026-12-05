import { z } from 'zod';
import { HttpError } from '../../lib/http-error.js';
import type { RecommendationInput } from './schemas.js';

type Topic = Omit<RecommendationInput, 'requestId' | 'challengePercent'>;
export interface Candidate {
    id: string;
    prompt: string;
    question: string;
    selections: string[];
    customDifficulty: string | null;
}
export interface RecommendationAiClient {
    tags(input: Topic): Promise<string[]>;
    match(input: Topic, candidates: Candidate[]): Promise<string | null>;
}

const tagsSchema = z
    .object({
        tags: z
            .array(
                z
                    .string()
                    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
                    .max(32),
            )
            .min(1)
            .max(5)
            .refine((tags) => new Set(tags).size === tags.length),
    })
    .strict();
const matchSchema = z.object({ questionId: z.union([z.uuid(), z.literal('')]) }).strict();

export function createRecommendationAiClient(options: {
    baseUrl: string;
    serviceToken?: string;
    timeoutMs: number;
    fetchImpl?: typeof fetch;
}): RecommendationAiClient {
    async function request<T>(path: string, input: unknown, schema: z.ZodType<T>): Promise<T> {
        if (!options.serviceToken)
            throw new HttpError(
                503,
                'AI_SERVICE_AUTH_UNAVAILABLE',
                'AI service authentication is not configured.',
            );
        const signal = AbortSignal.timeout(options.timeoutMs);
        let response: Response;
        try {
            response = await (options.fetchImpl ?? fetch)(new URL(path, options.baseUrl), {
                method: 'POST',
                headers: {
                    'content-type': 'application/json',
                    'x-service-token': options.serviceToken,
                },
                body: JSON.stringify(input),
                signal,
            });
        } catch {
            throw new HttpError(
                503,
                'AI_SERVICE_UNAVAILABLE',
                'Recommendation analysis is unavailable.',
            );
        }
        if (!response.ok)
            throw new HttpError(
                503,
                'AI_SERVICE_UNAVAILABLE',
                'Recommendation analysis is unavailable.',
            );
        let body: unknown;
        try {
            body = await response.json();
        } catch {
            throw new HttpError(
                502,
                'AI_INVALID_RESPONSE',
                'Recommendation analysis returned invalid data.',
            );
        }
        const result = schema.safeParse(body);
        if (!result.success)
            throw new HttpError(
                502,
                'AI_INVALID_RESPONSE',
                'Recommendation analysis returned invalid data.',
            );
        return result.data;
    }

    return {
        async tags(input) {
            return (await request('/internal/v1/recommendations/tags', input, tagsSchema)).tags;
        },
        async match(input, candidates) {
            const result = await request(
                '/internal/v1/recommendations/match',
                { ...input, candidates },
                matchSchema,
            );
            if (
                result.questionId &&
                !candidates.some((candidate) => candidate.id === result.questionId)
            ) {
                throw new HttpError(
                    502,
                    'AI_INVALID_RESPONSE',
                    'Recommendation analysis returned invalid data.',
                );
            }
            return result.questionId || null;
        },
    };
}
