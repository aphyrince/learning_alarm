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
    type GenerateQuestionRequest,
    type GeneratedQuestion,
} from './schemas.js';
import { isSimilarQuestion, validateQuestion, validateReview, type ValidationFailure } from './output-validation.js';
import { createReviewPrompts, isPassingReview, type QuestionReview } from './validation.js';

export type GenerationDiagnostic =
    | {
          type: 'validation_failure';
          provider: ProviderName;
          role: 'generator' | 'validator';
          failure: ValidationFailure;
      }
    | {
          type: 'provider_response';
          provider: ProviderName;
          role: 'generator' | 'validator';
          finishReason?: string;
          contentTypes?: string[];
          inputTokens?: number;
          outputTokens?: number;
          thinkingTokens?: number;
      };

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
    onDiagnostic?: (event: GenerationDiagnostic) => void;
    maxGenerationAttempts?: 1 | 2;
    maxProviderAttempts?: 1 | 2;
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

function promptFeedback(reviews: QuestionReview[]): string[] {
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
        if (options.validators.length !== 2) {
            throw new Error('Exactly two question validators are required.');
        }
        const names = [
            options.generator.name,
            ...options.validators.map((validator) => validator.name),
        ];
        if (!names.every((name) => name === 'mock') && new Set(names).size !== names.length) {
            throw new Error('Generator and validators must use distinct providers.');
        }
        if (
            ![1, 2].includes(options.maxGenerationAttempts ?? 2) ||
            ![1, 2].includes(options.maxProviderAttempts ?? 2)
        ) {
            throw new Error('Invalid generation or provider attempt limit.');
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
            const maxProviderAttempts = this.options.maxProviderAttempts ?? 2;
            for (let attempt = 0; attempt < maxProviderAttempts; attempt += 1) {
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
                    this.options.onDiagnostic?.({
                        type: 'provider_response',
                        provider: provider.name,
                        role,
                        ...result.metadata,
                        ...result.usage,
                    });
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
                    if (error instanceof ProviderError && error.diagnostics) {
                        this.options.onDiagnostic?.({
                            type: 'provider_response',
                            provider: provider.name,
                            role,
                            finishReason: error.diagnostics.finishReason,
                            contentTypes: error.diagnostics.contentTypes,
                            ...error.diagnostics.usage,
                        });
                    }
                    if (controller.signal.aborted) {
                        throw new HttpError(
                            504,
                            'GENERATION_TIMEOUT',
                            'Question generation timed out.',
                        );
                    }
                    if (
                        error instanceof ProviderError &&
                        error.retryable &&
                        attempt + 1 < maxProviderAttempts
                    ) {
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
            const maxGenerationAttempts = this.options.maxGenerationAttempts ?? 2;
            for (let round = 1; round <= maxGenerationAttempts; round += 1) {
                const generated = await call(this.options.generator, 'generator', (signal) =>
                    this.options.generator.generate(input, signal, feedback),
                );
                const questionResult = validateQuestion(generated.content, input);
                if (!questionResult.success) {
                    this.options.onDiagnostic?.({
                        type: 'validation_failure',
                        provider: this.options.generator.name,
                        role: 'generator',
                        failure: questionResult.failure,
                    });
                    feedback = ['invalid_question_or_request_mismatch'];
                    if (round === maxGenerationAttempts) break;
                    continue;
                }
                const question = questionResult.value;
                if (input.excludedQuestions?.some(
                    (previous) => isSimilarQuestion(previous, question.question),
                )) {
                    feedback = ['duplicate_question: choose a different concept or application'];
                    continue;
                }

                const validations = await Promise.allSettled(
                    this.options.validators.map(async (provider) => {
                        const prompts = createReviewPrompts(input, question);
                        const result = await call(provider, 'validator', (signal) =>
                            provider.complete(prompts.systemPrompt, prompts.userPrompt, signal),
                        );
                        const review = validateReview(result.content);
                        if (!review.success) {
                            this.options.onDiagnostic?.({
                                type: 'validation_failure',
                                provider: provider.name,
                                role: 'validator',
                                failure: review.failure,
                            });
                            throw new HttpError(
                                502,
                                'INVALID_VALIDATION_RESULT',
                                'A validator returned an invalid result.',
                            );
                        }
                        return review.value;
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
