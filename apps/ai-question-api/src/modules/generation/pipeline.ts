import { HttpError } from '../../lib/http-error.js';
import { systemPrompt, userPrompt } from '../providers/prompt.js';
import {
    ProviderError,
    type ProviderName,
    type ProviderResult,
    type QuestionProvider,
} from '../providers/provider.js';
import {
    generateQuestionRequestSchema,
    generatedQuestionSchema,
    type GenerateQuestionRequest,
    type GeneratedQuestion,
} from './schemas.js';
import {
    createReviewPrompts,
    isPassingReview,
    questionReviewSchema,
    type QuestionReview,
} from './validation.js';

export interface ProviderUsageRecord {
    provider: ProviderName;
    role: 'generator' | 'validator';
    inputTokens: number;
    outputTokens: number;
}

export interface GenerationResult {
    question: GeneratedQuestion;
    generationAttempts: number;
    providerUsage: ProviderUsageRecord[];
}

export interface GenerationPipelineOptions {
    generator: QuestionProvider;
    validators: QuestionProvider[];
    maxJobTokens: number;
    maxConcurrentProviderCalls: number;
    jobTimeoutMs: number;
}

interface WaitingProviderCall {
    resolve: (release: () => void) => void;
    reject: (error: Error) => void;
    signal: AbortSignal;
    onAbort: () => void;
}

class ProviderCallLimiter {
    private active = 0;
    private readonly waiting: WaitingProviderCall[] = [];

    constructor(
        private readonly limit: number,
        private readonly maxWaiting: number,
    ) {}

    async run<T>(operation: () => Promise<T>, signal: AbortSignal): Promise<T> {
        const release = await this.acquire(signal);
        try {
            return await operation();
        } finally {
            release();
        }
    }

    private acquire(signal: AbortSignal): Promise<() => void> {
        if (signal.aborted) {
            return Promise.reject(new DOMException('The operation was aborted.', 'AbortError'));
        }
        if (this.active < this.limit) {
            this.active += 1;
            return Promise.resolve(() => this.release());
        }
        if (this.waiting.length >= this.maxWaiting) {
            return Promise.reject(
                new HttpError(
                    429,
                    'PROVIDER_CONCURRENCY_LIMIT',
                    'Question provider capacity is temporarily exhausted.',
                ),
            );
        }

        return new Promise((resolve, reject) => {
            const waiter: WaitingProviderCall = {
                resolve,
                reject,
                signal,
                onAbort: () => {
                    const index = this.waiting.indexOf(waiter);
                    if (index >= 0) this.waiting.splice(index, 1);
                    reject(new DOMException('The operation was aborted.', 'AbortError'));
                },
            };
            signal.addEventListener('abort', waiter.onAbort, { once: true });
            this.waiting.push(waiter);
        });
    }

    private release(): void {
        while (this.waiting.length > 0) {
            const waiter = this.waiting.shift();
            if (!waiter) return;
            waiter.signal.removeEventListener('abort', waiter.onAbort);
            if (waiter.signal.aborted) {
                waiter.reject(new DOMException('The operation was aborted.', 'AbortError'));
                continue;
            }
            waiter.resolve(() => this.release());
            return;
        }
        this.active -= 1;
    }
}

function waitForRetry(delayMs: number, signal: AbortSignal): Promise<void> {
    if (signal.aborted) {
        return Promise.reject(new DOMException('The operation was aborted.', 'AbortError'));
    }
    return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
            signal.removeEventListener('abort', onAbort);
            resolve();
        }, delayMs);
        const onAbort = () => {
            clearTimeout(timeout);
            reject(new DOMException('The operation was aborted.', 'AbortError'));
        };
        signal.addEventListener('abort', onAbort, { once: true });
    });
}

function parseQuestion(content: string): GeneratedQuestion | undefined {
    let value: unknown;
    try {
        value = JSON.parse(content);
    } catch {
        return undefined;
    }
    const result = generatedQuestionSchema.safeParse(value);
    return result.success ? result.data : undefined;
}

function parseReview(content: string) {
    let value: unknown;
    try {
        value = JSON.parse(content);
    } catch {
        throw new HttpError(502, 'INVALID_VALIDATION_RESULT', 'A validator returned an invalid result.');
    }
    const result = questionReviewSchema.safeParse(value);
    if (!result.success) {
        throw new HttpError(502, 'INVALID_VALIDATION_RESULT', 'A validator returned an invalid result.');
    }
    return result.data;
}

function promptFeedback(reviews: ReturnType<typeof parseReview>[]): string[] {
    const feedback = new Set<string>();
    for (const review of reviews) {
        for (const reason of review.reasonCodes) feedback.add(reason);
        if (review.verdict === 'fail' && review.reasonCodes.length === 0) {
            feedback.add('review_disagreement');
        }
    }
    return [...feedback];
}

export class QuestionGenerationPipeline {
    private readonly limiter: ProviderCallLimiter;

    constructor(private readonly options: GenerationPipelineOptions) {
        if (options.validators.length !== 3) {
            throw new Error('Exactly three question validators are required.');
        }
        this.limiter = new ProviderCallLimiter(
            options.maxConcurrentProviderCalls,
            options.maxConcurrentProviderCalls * 10,
        );
    }

    async generate(request: GenerateQuestionRequest): Promise<GenerationResult> {
        const input = generateQuestionRequestSchema.parse(request);
        const controller = new AbortController();
        const timeout = setTimeout(
            () => controller.abort(new DOMException('Generation timed out.', 'TimeoutError')),
            this.options.jobTimeoutMs,
        );
        const usage: ProviderUsageRecord[] = [];
        let totalTokens = 0;
        let feedback: string[] = [];

        const call = async (
            provider: QuestionProvider,
            role: ProviderUsageRecord['role'],
            operation: (signal: AbortSignal) => Promise<ProviderResult>,
        ): Promise<ProviderResult> => {
            for (let attempt = 0; attempt < 2; attempt += 1) {
                try {
                    const result = await this.limiter.run(
                        () => operation(controller.signal),
                        controller.signal,
                    );
                    const record = {
                        provider: provider.name,
                        role,
                        inputTokens: result.usage.inputTokens,
                        outputTokens: result.usage.outputTokens,
                    } satisfies ProviderUsageRecord;
                    usage.push(record);
                    totalTokens += record.inputTokens + record.outputTokens;
                    if (totalTokens > this.options.maxJobTokens) {
                        throw new HttpError(
                            422,
                            'TOKEN_BUDGET_EXCEEDED',
                            'The generation request exceeded its token budget.',
                        );
                    }
                    return result;
                } catch (error) {
                    if (error instanceof HttpError) throw error;
                    if (controller.signal.aborted) {
                        throw new HttpError(504, 'GENERATION_TIMEOUT', 'Question generation timed out.');
                    }
                    if (error instanceof ProviderError && error.retryable && attempt === 0) {
                        const delayMs = error.retryAfterMs ?? 150 + Math.floor(Math.random() * 200);
                        if (delayMs > 5_000) {
                            throw new HttpError(
                                503,
                                'PROVIDER_UNAVAILABLE',
                                'A question provider is temporarily unavailable.',
                            );
                        }
                        try {
                            await waitForRetry(delayMs, controller.signal);
                        } catch {
                            throw new HttpError(
                                504,
                                'GENERATION_TIMEOUT',
                                'Question generation timed out.',
                            );
                        }
                        continue;
                    }
                    throw new HttpError(
                        error instanceof ProviderError && error.retryable ? 503 : 502,
                        'PROVIDER_REQUEST_FAILED',
                        'A question provider request failed.',
                    );
                }
            }
            throw new HttpError(503, 'PROVIDER_UNAVAILABLE', 'A question provider is unavailable.');
        };

        try {
            for (let round = 1; round <= 2; round += 1) {
                const generated = await call(this.options.generator, 'generator', (signal) =>
                    this.options.generator.generate(input, signal, feedback),
                );
                const question = parseQuestion(generated.content);
                const matchesRequest =
                    question !== undefined &&
                    question.prompt === input.studyPrompt &&
                    question.difficulty === input.difficulty;
                if (!question || !matchesRequest) {
                    feedback = ['invalid_question_or_request_mismatch'];
                    if (round === 2) break;
                    continue;
                }

                const validations = await Promise.allSettled(
                    this.options.validators.map(async (provider) => {
                        const prompts = createReviewPrompts(input, question);
                        const result = await call(provider, 'validator', (signal) =>
                            provider.complete(prompts.systemPrompt, prompts.userPrompt, signal),
                        );
                        return parseReview(result.content);
                    }),
                );
                const reviews: QuestionReview[] = [];
                for (const validation of validations) {
                    if (validation.status === 'rejected') throw validation.reason;
                    reviews.push(validation.value);
                }
                if (reviews.every(isPassingReview)) {
                    clearTimeout(timeout);
                    return {
                        question,
                        generationAttempts: round,
                        providerUsage: usage,
                    };
                }

                feedback = promptFeedback(reviews);
                if (feedback.length === 0) feedback = ['review_disagreement'];
            }
            throw new HttpError(
                422,
                'QUESTION_VALIDATION_FAILED',
                'The generated question did not pass independent validation.',
            );
        } finally {
            clearTimeout(timeout);
        }
    }
}
