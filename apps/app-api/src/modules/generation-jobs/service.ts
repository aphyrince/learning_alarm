import { createHash } from 'node:crypto';
import { HttpError } from '../../lib/http-error.js';
import type { AiGenerationResult, AiQuestionClient } from './ai-client.js';
import type { GenerationJobRepository } from './repository.js';
import type { CreateGenerationJobInput, GenerationJobResponse } from './schemas.js';

export interface GenerationJobServiceOptions {
    repository: GenerationJobRepository;
    aiClient: AiQuestionClient;
    jobTtlHours: number;
    now?: () => Date;
    staleAfterMs?: number;
}

export interface ProcessedGenerationJob {
    jobId: string;
    status: 'succeeded' | 'failed';
    failureCode?: string;
}

function toFailureCode(error: unknown): string {
    if (error instanceof HttpError) {
        if (error.code === 'QUESTION_VALIDATION_FAILED') return error.code;
        if (error.code === 'AI_GENERATION_TIMEOUT') return 'GENERATION_TIMEOUT';
        if (error.code === 'AI_INVALID_RESPONSE') return error.code;
    }
    return 'AI_SERVICE_UNAVAILABLE';
}

function toResponse(
    job: Awaited<ReturnType<GenerationJobRepository['findForUser']>>,
): GenerationJobResponse {
    if (!job) throw new HttpError(404, 'GENERATION_JOB_NOT_FOUND', 'Generation job not found.');
    return {
        jobId: job.id,
        status: job.status,
        createdAt: job.createdAt,
        updatedAt: job.updatedAt,
        expiresAt: job.expiresAt,
        ...(job.failureCode === null ? {} : { failureCode: job.failureCode }),
        ...(job.generationAttempts === undefined
            ? {}
            : { generationAttempts: job.generationAttempts }),
        ...(job.question === undefined ? {} : { question: job.question }),
    };
}

export function createGenerationJobService(options: GenerationJobServiceOptions) {
    const now = options.now ?? (() => new Date());
    const staleAfterMs = options.staleAfterMs ?? 5 * 60 * 1000;

    const processJob = async (onlyJobId?: string): Promise<ProcessedGenerationJob | null> => {
        const startedAt = now();
        const job = await options.repository.claimNext(
            startedAt,
            new Date(startedAt.getTime() - staleAfterMs),
            onlyJobId,
        );
        if (!job) return null;

        const excludedQuestions = await options.repository.recentQuestions(job.userId, job.studyPrompt);
        let result: AiGenerationResult;
        try {
            result = await options.aiClient.generate({
                jobId: job.id,
                requestId: job.requestId,
                studyPrompt: job.studyPrompt,
                difficulty: job.difficulty,
                ...(excludedQuestions.length ? { excludedQuestions } : {}),
                ...(job.customDifficulty === undefined
                    ? {}
                    : { customDifficulty: job.customDifficulty }),
            });
        } catch (error) {
            const failureCode = toFailureCode(error);
            await options.repository.fail(job.id, failureCode, now());
            return { jobId: job.id, status: 'failed', failureCode };
        }

        if (
            result.question.prompt !== job.studyPrompt ||
            result.question.difficulty !== job.difficulty
        ) {
            const failureCode = 'AI_INVALID_RESPONSE';
            await options.repository.fail(job.id, failureCode, now());
            return { jobId: job.id, status: 'failed', failureCode };
        }

        const completed = await options.repository.complete(job.id, result, now());
        if (!completed) return { jobId: job.id, status: 'failed', failureCode: 'DUPLICATE_QUESTION' };
        return { jobId: job.id, status: 'succeeded' };
    };

    return {
        async create(userId: string, input: CreateGenerationJobInput) {
            const requestHash = createHash('sha256')
                .update(JSON.stringify({ alarmId: input.alarmId }))
                .digest('hex');
            const createdAt = now();
            const result = await options.repository.createForAlarm(userId, {
                alarmId: input.alarmId,
                idempotencyKey: input.requestId,
                requestHash,
                now: createdAt,
                expiresAt: new Date(createdAt.getTime() + options.jobTtlHours * 60 * 60 * 1000),
            });
            if (result.status === 'alarm_not_found') {
                throw new HttpError(404, 'ALARM_NOT_FOUND', 'Enabled alarm not found.');
            }
            if (result.status === 'idempotency_conflict') {
                throw new HttpError(
                    409,
                    'IDEMPOTENCY_CONFLICT',
                    'Request ID was already used with different data.',
                );
            }
            return {
                created: result.status === 'created',
                job: toResponse(result.job),
            };
        },

        async get(userId: string, jobId: string) {
            return toResponse(await options.repository.findForUser(userId, jobId));
        },

        async processNext(): Promise<ProcessedGenerationJob | null> {
            return processJob();
        },

        async processJob(jobId: string): Promise<ProcessedGenerationJob | null> {
            return processJob(jobId);
        },
    };
}

export type GenerationJobService = ReturnType<typeof createGenerationJobService>;
