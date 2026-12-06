import { and, asc, eq, gt, isNull, lt, or, sql } from 'drizzle-orm';
import type { AppDatabase } from '../../db/client.js';
import { alarms } from '../../db/schema/alarms.js';
import {
    questionGenerationJobs,
    questionRecommendations,
    questionTags,
    questions,
} from '../../db/schema/questions.js';
import type { QuestionResponse } from '../questions/schemas.js';
import { isSimilarQuestion, readQuestionHistory } from '../questions/question-history.js';
import type { AiGenerationRequest, AiGenerationResult } from './ai-client.js';

export interface NewGenerationJob {
    alarmId: string;
    idempotencyKey: string;
    requestHash: string;
    expiresAt: Date;
    now: Date;
}

export type CreateGenerationJobResult =
    | { status: 'created'; job: GenerationJobRow }
    | { status: 'replayed'; job: GenerationJobRow }
    | { status: 'alarm_not_found' }
    | { status: 'idempotency_conflict' };

export interface GenerationJobRow {
    id: string;
    status: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';
    failureCode: string | null;
    generationAttempts: number | undefined;
    question: QuestionResponse | undefined;
    createdAt: Date;
    updatedAt: Date;
    expiresAt: Date;
}

export interface ClaimedGenerationJob extends AiGenerationRequest {
    id: string;
    userId: string;
}

type GenerationJobReader = Pick<AppDatabase, 'select'>;

function readGenerationAttempts(value: Record<string, unknown> | null): number | undefined {
    const attempts = value?.generationAttempts;
    return typeof attempts === 'number' &&
        Number.isInteger(attempts) &&
        attempts >= 1 &&
        attempts <= 2
        ? attempts
        : undefined;
}

function toQuestionResponse(row: {
    id: string;
    topic: string;
    prompt: string;
    question: string;
    selections: string[];
    difficulty: '쉬움' | '보통' | '어려움' | '커스텀';
    customDifficulty: string | null;
    createdAt: Date;
}): QuestionResponse {
    const { customDifficulty, ...question } = row;
    return { ...question, ...(customDifficulty === null ? {} : { customDifficulty }) };
}

export function createGenerationJobRepository(db: AppDatabase) {
    const getQuestion = async (
        reader: GenerationJobReader,
        jobId: string,
    ): Promise<QuestionResponse | undefined> => {
        const [row] = await reader
            .select({
                id: questions.id,
                topic: questions.topic,
                prompt: questions.prompt,
                question: questions.question,
                selections: questions.selections,
                difficulty: questions.difficulty,
                customDifficulty: questions.customDifficulty,
                createdAt: questions.createdAt,
            })
            .from(questions)
            .where(and(eq(questions.generationJobId, jobId), isNull(questions.deletedAt)))
            .limit(1);
        return row ? toQuestionResponse(row) : undefined;
    };

    const toJobRow = async (
        job: {
            id: string;
            status: GenerationJobRow['status'];
            failureCode: string | null;
            providerUsage: Record<string, unknown> | null;
            createdAt: Date;
            updatedAt: Date;
            expiresAt: Date;
        },
        reader: GenerationJobReader = db,
    ): Promise<GenerationJobRow> => ({
        id: job.id,
        status: job.status,
        failureCode: job.failureCode,
        generationAttempts: readGenerationAttempts(job.providerUsage),
        question: job.status === 'succeeded' ? await getQuestion(reader, job.id) : undefined,
        createdAt: job.createdAt,
        updatedAt: job.updatedAt,
        expiresAt: job.expiresAt,
    });

    return {
        async createForAlarm(
            userId: string,
            input: NewGenerationJob,
        ): Promise<CreateGenerationJobResult> {
            return db.transaction(async (tx) => {
                const findExisting = async () => {
                    const [existing] = await tx
                        .select()
                        .from(questionGenerationJobs)
                        .where(
                            and(
                                eq(questionGenerationJobs.userId, userId),
                                eq(questionGenerationJobs.idempotencyKey, input.idempotencyKey),
                            ),
                        )
                        .limit(1);
                    return existing;
                };
                const existing = await findExisting();
                if (existing) {
                    if (existing.requestHash !== input.requestHash) {
                        return { status: 'idempotency_conflict' };
                    }
                    return { status: 'replayed', job: await toJobRow(existing, tx) };
                }

                const [alarm] = await tx
                    .select({
                        id: alarms.id,
                        studyPrompt: alarms.studyPrompt,
                        difficulty: alarms.difficulty,
                    })
                    .from(alarms)
                    .where(
                        and(
                            eq(alarms.id, input.alarmId),
                            eq(alarms.userId, userId),
                            eq(alarms.isEnabled, true),
                            isNull(alarms.deletedAt),
                        ),
                    )
                    .limit(1);
                if (!alarm) return { status: 'alarm_not_found' };

                const [created] = await tx
                    .insert(questionGenerationJobs)
                    .values({
                        userId,
                        alarmId: alarm.id,
                        idempotencyKey: input.idempotencyKey,
                        requestHash: input.requestHash,
                        promptSnapshot: alarm.studyPrompt,
                        difficultySnapshot: alarm.difficulty,
                        expiresAt: input.expiresAt,
                    })
                    .onConflictDoNothing({
                        target: [
                            questionGenerationJobs.userId,
                            questionGenerationJobs.idempotencyKey,
                        ],
                    })
                    .returning();
                if (created) return { status: 'created', job: await toJobRow(created) };

                const concurrentExisting = await findExisting();
                if (!concurrentExisting) {
                    throw new Error('Idempotent generation job conflict was not found.');
                }
                if (concurrentExisting.requestHash !== input.requestHash) {
                    return { status: 'idempotency_conflict' };
                }
                return { status: 'replayed', job: await toJobRow(concurrentExisting, tx) };
            });
        },

        async findForUser(userId: string, jobId: string): Promise<GenerationJobRow | null> {
            const [job] = await db
                .select()
                .from(questionGenerationJobs)
                .where(
                    and(
                        eq(questionGenerationJobs.id, jobId),
                        eq(questionGenerationJobs.userId, userId),
                    ),
                )
                .limit(1);
            return job ? toJobRow(job) : null;
        },

        async claimNext(
            now: Date,
            staleAfter: Date,
            onlyJobId?: string,
        ): Promise<ClaimedGenerationJob | null> {
            return db.transaction(async (tx) => {
                const jobScope =
                    onlyJobId === undefined ? undefined : eq(questionGenerationJobs.id, onlyJobId);
                await tx
                    .update(questionGenerationJobs)
                    .set({
                        status: 'failed',
                        failureCode: 'JOB_EXPIRED',
                        updatedAt: now,
                    })
                    .where(
                        and(
                            eq(questionGenerationJobs.status, 'queued'),
                            lt(questionGenerationJobs.expiresAt, now),
                            jobScope,
                        ),
                    );
                await tx
                    .update(questionGenerationJobs)
                    .set({
                        status: 'failed',
                        failureCode: 'WORKER_TIMEOUT',
                        updatedAt: now,
                    })
                    .where(
                        and(
                            eq(questionGenerationJobs.status, 'running'),
                            lt(questionGenerationJobs.updatedAt, staleAfter),
                            jobScope,
                        ),
                    );

                const [candidate] = await tx
                    .select({
                        id: questionGenerationJobs.id,
                        userId: questionGenerationJobs.userId,
                        idempotencyKey: questionGenerationJobs.idempotencyKey,
                        promptSnapshot: questionGenerationJobs.promptSnapshot,
                        difficultySnapshot: questionGenerationJobs.difficultySnapshot,
                        customDifficultySnapshot: questionGenerationJobs.customDifficultySnapshot,
                    })
                    .from(questionGenerationJobs)
                    .where(
                        and(
                            eq(questionGenerationJobs.status, 'queued'),
                            gt(questionGenerationJobs.expiresAt, now),
                            jobScope,
                        ),
                    )
                    .orderBy(asc(questionGenerationJobs.createdAt), asc(questionGenerationJobs.id))
                    .limit(1)
                    .for('update', { skipLocked: true });
                if (!candidate) return null;

                const [claimed] = await tx
                    .update(questionGenerationJobs)
                    .set({
                        status: 'running',
                        attemptCount: sql`${questionGenerationJobs.attemptCount} + 1`,
                        updatedAt: now,
                    })
                    .where(
                        and(
                            eq(questionGenerationJobs.id, candidate.id),
                            eq(questionGenerationJobs.status, 'queued'),
                        ),
                    )
                    .returning({ id: questionGenerationJobs.id });
                if (!claimed) return null;

                return {
                    id: candidate.id,
                    jobId: candidate.id,
                    requestId: candidate.idempotencyKey,
                    userId: candidate.userId,
                    studyPrompt: candidate.promptSnapshot,
                    difficulty: candidate.difficultySnapshot,
                    ...(candidate.customDifficultySnapshot === null
                        ? {}
                        : { customDifficulty: candidate.customDifficultySnapshot }),
                };
            });
        },

        async recentQuestions(userId: string, prompt: string): Promise<string[]> {
            const history = await readQuestionHistory(db, userId);
            return history
                .filter((item) => item.prompt === prompt && item.question.length <= 300)
                .slice(0, 50)
                .map((item) => item.question);
        },

        async complete(jobId: string, result: AiGenerationResult, now: Date): Promise<boolean> {
            return db.transaction(async (tx) => {
                const [owner] = await tx.select({ userId: questionGenerationJobs.userId })
                    .from(questionGenerationJobs)
                    .where(eq(questionGenerationJobs.id, jobId))
                    .limit(1);
                if (!owner) throw new Error('Question generation job was not found.');
                await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${owner.userId}, 0))`);
                const [job] = await tx
                    .select({
                        userId: questionGenerationJobs.userId,
                        customDifficulty: questionGenerationJobs.customDifficultySnapshot,
                    })
                    .from(questionGenerationJobs)
                    .where(
                        and(
                            eq(questionGenerationJobs.id, jobId),
                            eq(questionGenerationJobs.status, 'running'),
                        ),
                    )
                    .limit(1)
                    .for('update');
                if (!job) throw new Error('Question generation job is not running.');

                const history = await readQuestionHistory(tx, job.userId);
                if (history.some((item) => isSimilarQuestion(item.question, result.question.question))) {
                    await tx.update(questionGenerationJobs)
                        .set({ status: 'failed', failureCode: 'DUPLICATE_QUESTION', updatedAt: now,
                            providerUsage: { generationAttempts: result.generationAttempts, providers: result.providerUsage } })
                        .where(eq(questionGenerationJobs.id, jobId));
                    return false;
                }
                const [question] = await tx
                    .insert(questions)
                    .values({
                        ownerUserId: job.userId,
                        generationJobId: jobId,
                        topic: result.question.topic,
                        prompt: result.question.prompt,
                        question: result.question.question,
                        selections: result.question.selections,
                        answer: result.question.answer,
                        explanation: result.question.explanation,
                        difficulty: result.question.difficulty,
                        customDifficulty: job.customDifficulty,
                        validationSummary: {
                            generationAttempts: result.generationAttempts,
                            providerUsage: result.providerUsage,
                        },
                    })
                    .returning({ id: questions.id });
                if (!question) throw new Error('Question insert returned no row.');
                const [recommendation] = await tx
                    .select({ id: questionRecommendations.id, tags: questionRecommendations.tags })
                    .from(questionRecommendations)
                    .where(eq(questionRecommendations.generationJobId, jobId))
                    .limit(1);
                if (recommendation) {
                    if (recommendation.tags.length > 0) {
                        await tx
                            .insert(questionTags)
                            .values(
                                recommendation.tags.map((tag) => ({
                                    questionId: question.id,
                                    tag,
                                })),
                            );
                    }
                    await tx
                        .update(questionRecommendations)
                        .set({ questionId: question.id })
                        .where(eq(questionRecommendations.id, recommendation.id));
                }
                const [updated] = await tx
                    .update(questionGenerationJobs)
                    .set({
                        status: 'succeeded',
                        failureCode: null,
                        providerUsage: {
                            generationAttempts: result.generationAttempts,
                            providers: result.providerUsage,
                        },
                        updatedAt: now,
                    })
                    .where(eq(questionGenerationJobs.id, jobId))
                    .returning({ id: questionGenerationJobs.id });
                if (!updated) throw new Error('Question generation job update failed.');
                return true;
            });
        },

        async fail(jobId: string, failureCode: string, now: Date): Promise<void> {
            await db
                .update(questionGenerationJobs)
                .set({ status: 'failed', failureCode, updatedAt: now })
                .where(
                    and(
                        eq(questionGenerationJobs.id, jobId),
                        eq(questionGenerationJobs.status, 'running'),
                    ),
                );
        },
    };
}

export type GenerationJobRepository = ReturnType<typeof createGenerationJobRepository>;
