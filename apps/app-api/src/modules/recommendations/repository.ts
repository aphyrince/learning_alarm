import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, exists, inArray, isNull, ne, notExists, or, sql } from 'drizzle-orm';
import type { AppDatabase } from '../../db/client.js';
import { questionAttempts, questionGenerationJobs, questionRecommendations, questionTags, questions } from '../../db/schema/questions.js';
import { HttpError } from '../../lib/http-error.js';
import type { RecommendationInput, RecommendationResponse } from './schemas.js';
import type { Candidate } from './ai-client.js';
import { isSimilarQuestion, readQuestionHistory } from '../questions/question-history.js';

export function createRecommendationRepository(db: AppDatabase) {
    async function read(userId: string, recommendationId: string): Promise<RecommendationResponse | null> {
        const [row] = await db.select({
            id: questionRecommendations.id,
            jobId: questionRecommendations.generationJobId,
            questionId: questionRecommendations.questionId,
            jobStatus: questionGenerationJobs.status,
            failureCode: questionGenerationJobs.failureCode,
            topic: questions.topic,
            prompt: questions.prompt,
            question: questions.question,
            selections: questions.selections,
            difficulty: questions.difficulty,
            customDifficulty: questions.customDifficulty,
            createdAt: questions.createdAt,
        }).from(questionRecommendations)
            .leftJoin(questionGenerationJobs, eq(questionRecommendations.generationJobId, questionGenerationJobs.id))
            .leftJoin(questions, and(eq(questionRecommendations.questionId, questions.id), isNull(questions.deletedAt)))
            .where(and(eq(questionRecommendations.id, recommendationId), eq(questionRecommendations.userId, userId)))
            .limit(1);
        if (!row) return null;
        if (row.questionId) {
            if (row.topic === null || row.prompt === null || row.question === null || row.selections === null ||
                row.difficulty === null || row.createdAt === null) {
                throw new HttpError(404, 'QUESTION_NOT_FOUND', 'Recommended question is no longer available.');
            }
            return {
                recommendationId: row.id,
                status: 'ready',
                ...(row.jobId === null ? {} : { jobId: row.jobId }),
                question: {
                    id: row.questionId, topic: row.topic, prompt: row.prompt, question: row.question,
                    selections: row.selections, difficulty: row.difficulty, createdAt: row.createdAt,
                    ...(row.customDifficulty === null ? {} : { customDifficulty: row.customDifficulty }),
                },
            };
        }
        if (!row.jobId || !row.jobStatus || row.jobStatus === 'succeeded') {
            throw new Error('Recommendation has no available question or active generation job.');
        }
        return {
            recommendationId: row.id,
            jobId: row.jobId,
            status: row.jobStatus,
            ...(row.failureCode === null ? {} : { failureCode: row.failureCode }),
        };
    }

    return {
        async findById(userId: string, id: string) { return read(userId, id); },
        async findByRequest(userId: string, requestId: string, requestHash: string) {
            const [existing] = await db.select({
                id: questionRecommendations.id,
                hash: questionRecommendations.requestHash,
            }).from(questionRecommendations)
                .where(and(eq(questionRecommendations.userId, userId), eq(questionRecommendations.requestId, requestId)))
                .limit(1);
            if (!existing) return null;
            if (existing.hash !== requestHash) {
                throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'Request ID was already used with different data.');
            }
            return read(userId, existing.id);
        },
        async findCachedTags(userId: string, requestHash: string): Promise<string[] | null> {
            const [row] = await db.select({ tags: questionRecommendations.tags })
                .from(questionRecommendations)
                .where(and(
                    eq(questionRecommendations.userId, userId),
                    eq(questionRecommendations.requestHash, requestHash),
                ))
                .orderBy(desc(questionRecommendations.createdAt), desc(questionRecommendations.id))
                .limit(1);
            return row?.tags ?? null;
        },
        async candidates(userId: string, input: RecommendationInput, tags: string[]): Promise<Candidate[]> {
            const history = await readQuestionHistory(db, userId);
            const candidates: Candidate[] = [];
            let lastId: string | undefined;
            while (candidates.length < 20) {
                const page = await db.selectDistinct({
                    id: questions.id, prompt: questions.prompt, question: questions.question,
                    selections: questions.selections, customDifficulty: questions.customDifficulty,
                })
                    .from(questions)
                    .innerJoin(questionTags, eq(questionTags.questionId, questions.id))
                    .where(and(
                        isNull(questions.deletedAt),
                        or(isNull(questions.ownerUserId), eq(questions.ownerUserId, userId)),
                        eq(questions.difficulty, input.difficulty),
                        inArray(questionTags.tag, tags),
                        lastId === undefined ? undefined : sql`${questions.id} > ${lastId}`,
                        notExists(db.select({ id: questionRecommendations.id }).from(questionRecommendations).where(
                            and(eq(questionRecommendations.userId, userId), eq(questionRecommendations.questionId, questions.id)),
                        )),
                    )).orderBy(asc(questions.id)).limit(20);
                for (const candidate of page) {
                    if (!history.some((item) => isSimilarQuestion(item.question, candidate.question))) {
                        candidates.push(candidate);
                    }
                }
                if (page.length < 20) break;
                lastId = page[page.length - 1]!.id;
            }
            return candidates.slice(0, 20);
        },
        async recentResults(userId: string, tags: string[]): Promise<boolean[]> {
            const first = db.selectDistinctOn([questionAttempts.questionId], {
                id: questionAttempts.id,
                isCorrect: questionAttempts.isCorrect,
                createdAt: questionAttempts.createdAt,
            }).from(questionAttempts)
                .innerJoin(questions, eq(questions.id, questionAttempts.questionId))
                .where(and(
                    eq(questionAttempts.userId, userId),
                    eq(questionAttempts.isGiveUp, false),
                    ne(questions.difficulty, '커스텀'),
                    exists(db.select({ id: questionTags.questionId }).from(questionTags)
                        .where(and(eq(questionTags.questionId, questions.id), inArray(questionTags.tag, tags)))),
                ))
                .orderBy(asc(questionAttempts.questionId), asc(questionAttempts.createdAt), asc(questionAttempts.id))
                .as('first_attempts');
            const rows = await db.select({ isCorrect: first.isCorrect }).from(first)
                .orderBy(desc(first.createdAt), desc(first.id)).limit(20);
            return rows.map((row) => row.isCorrect);
        },
        async create(userId: string, input: RecommendationInput, requestHash: string, tags: string[], selectedId: string | null, selectedDifficulty: RecommendationInput['difficulty'], expiresAt: Date) {
            const result = await db.transaction(async (tx) => {
                await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${userId}, 0))`);
                const [existing] = await tx.select({ id: questionRecommendations.id, hash: questionRecommendations.requestHash })
                    .from(questionRecommendations)
                    .where(and(eq(questionRecommendations.userId, userId), eq(questionRecommendations.requestId, input.requestId)))
                    .limit(1);
                if (existing) {
                    if (existing.hash !== requestHash) {
                        throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'Request ID was already used with different data.');
                    }
                    return { id: existing.id, created: false };
                }
                let availableId: string | null = null;
                if (selectedId) {
                    const [available] = await tx.select({ id: questions.id, question: questions.question }).from(questions).where(and(
                        eq(questions.id, selectedId), isNull(questions.deletedAt),
                        or(isNull(questions.ownerUserId), eq(questions.ownerUserId, userId)),
                        eq(questions.difficulty, selectedDifficulty),
                        exists(tx.select({ id: questionTags.questionId }).from(questionTags)
                            .where(and(eq(questionTags.questionId, questions.id), inArray(questionTags.tag, tags)))),
                        notExists(tx.select({ id: questionRecommendations.id }).from(questionRecommendations)
                            .where(and(eq(questionRecommendations.userId, userId), eq(questionRecommendations.questionId, questions.id)))),
                    )).limit(1);
                    if (!available) return null;
                    const history = await readQuestionHistory(tx, userId);
                    if (history.some((item) => isSimilarQuestion(item.question, available.question))) return null;
                    availableId = available.id;
                }
                const id = randomUUID();
                let jobId: string | null = null;
                if (!availableId) {
                    const [job] = await tx.insert(questionGenerationJobs).values({
                        userId,
                        idempotencyKey: id,
                        requestHash,
                        promptSnapshot: input.studyPrompt,
                        difficultySnapshot: input.difficulty,
                        customDifficultySnapshot: input.customDifficulty ?? null,
                        expiresAt,
                    }).returning({ id: questionGenerationJobs.id });
                    if (!job) throw new Error('Generation job insert returned no row.');
                    jobId = job.id;
                }
                await tx.insert(questionRecommendations).values({
                    id, userId, requestId: input.requestId, requestHash, tags,
                    questionId: availableId, generationJobId: jobId,
                });
                return { id, created: true };
            });
            if (!result) return null;
            const recommendation = await read(userId, result.id);
            if (!recommendation) throw new Error('Recommendation insert returned no row.');
            return { recommendation, created: result.created };
        },
    };
}

export type RecommendationRepository = ReturnType<typeof createRecommendationRepository>;
