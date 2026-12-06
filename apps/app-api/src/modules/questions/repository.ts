import { and, desc, eq, inArray, isNull, notExists, or } from 'drizzle-orm';
import type { AppDatabase } from '../../db/client.js';
import {
    coinAccounts,
    coinTransactions,
    questionAttemptRewards,
} from '../../db/schema/coins.js';
import { questionAttempts, questionPreparations, questionRecommendations, questionRewardClaims, questions } from '../../db/schema/questions.js';
import { HttpError } from '../../lib/http-error.js';
import type { AttemptResponse, QuestionResponse } from './schemas.js';

interface NewAttempt {
    questionId: string;
    submittedAnswer: string | null;
    giveUp: boolean;
    solveTime: number;
    solvedAt: Date;
    idempotencyKey: string;
    requestHash: string;
    rewardCoins: number;
    preparationId?: string;
}

type AttemptResult =
    | { status: 'created'; attempt: AttemptResponse }
    | { status: 'replayed'; attempt: AttemptResponse }
    | { status: 'question_not_found' }
    | { status: 'invalid_answer' }
    | { status: 'preparation_not_ready' }
    | { status: 'idempotency_conflict' };

function toAttempt(row: {
    id: string;
    userId: string;
    questionId: string;
    submittedAnswer: string | null;
    isGiveUp: boolean;
    isCorrect: boolean;
    solvedAt: Date;
    solveTimeSeconds: number;
    correctAnswer: string;
    explanation: string;
}): AttemptResponse {
    return {
        id: row.id,
        userId: row.userId,
        questionId: row.questionId,
        submittedAnswer: row.submittedAnswer,
        giveUp: row.isGiveUp,
        isCorrect: row.isCorrect,
        solvedAt: row.solvedAt,
        solveTime: row.solveTimeSeconds,
        correctAnswer: row.correctAnswer,
        explanation: row.explanation,
    };
}

export function createQuestionRepository(db: AppDatabase) {
    return {
        async list(userId: string, limit: number, skip: number): Promise<QuestionResponse[]> {
            const rows = await db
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
                .where(
                    and(
                        isNull(questions.deletedAt),
                        or(isNull(questions.ownerUserId), eq(questions.ownerUserId, userId)),
                        // 준비만 되고 아직 풀지 않은 문제는 미리 노출하지 않는다.
                        notExists(
                            db
                                .select({ id: questionPreparations.id })
                                .from(questionPreparations)
                                .innerJoin(
                                    questionRecommendations,
                                    eq(questionPreparations.recommendationId, questionRecommendations.id),
                                )
                                .where(
                                    and(
                                        eq(questionRecommendations.questionId, questions.id),
                                        inArray(questionPreparations.status, ['pending', 'ready', 'in_progress', 'held']),
                                    ),
                                ),
                        ),
                    ),
                )
                .orderBy(desc(questions.createdAt), desc(questions.id))
                .limit(limit)
                .offset(skip);
            return rows.map(({ customDifficulty, ...row }) => ({
                ...row,
                ...(customDifficulty === null ? {} : { customDifficulty }),
            }));
        },

        async getById(userId: string, questionId: string): Promise<QuestionResponse | null> {
            const [question] = await db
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
                .where(
                    and(
                        eq(questions.id, questionId),
                        isNull(questions.deletedAt),
                        or(isNull(questions.ownerUserId), eq(questions.ownerUserId, userId)),
                    ),
                )
                .limit(1);
            if (!question) return null;
            const { customDifficulty, ...row } = question;
            return { ...row, ...(customDifficulty === null ? {} : { customDifficulty }) };
        },

        async listAttempts(userId: string, limit: number, skip: number): Promise<AttemptResponse[]> {
            const rows = await db
                .select({
                    id: questionAttempts.id,
                    userId: questionAttempts.userId,
                    questionId: questionAttempts.questionId,
                    submittedAnswer: questionAttempts.submittedAnswer,
                    isGiveUp: questionAttempts.isGiveUp,
                    isCorrect: questionAttempts.isCorrect,
                    solvedAt: questionAttempts.solvedAt,
                    solveTimeSeconds: questionAttempts.solveTimeSeconds,
                    correctAnswer: questions.answer,
                    explanation: questions.explanation,
                })
                .from(questionAttempts)
                .innerJoin(questions, eq(questionAttempts.questionId, questions.id))
                .where(eq(questionAttempts.userId, userId))
                .orderBy(desc(questionAttempts.solvedAt), desc(questionAttempts.id))
                .limit(limit)
                .offset(skip);
            return rows.map(toAttempt);
        },

        async createAttempt(userId: string, input: NewAttempt): Promise<AttemptResult> {
            return db.transaction(async (tx) => {
                const findExisting = async () => {
                    const [existing] = await tx
                        .select({
                            id: questionAttempts.id,
                            userId: questionAttempts.userId,
                            questionId: questionAttempts.questionId,
                            submittedAnswer: questionAttempts.submittedAnswer,
                            isGiveUp: questionAttempts.isGiveUp,
                            isCorrect: questionAttempts.isCorrect,
                            solvedAt: questionAttempts.solvedAt,
                            solveTimeSeconds: questionAttempts.solveTimeSeconds,
                            requestHash: questionAttempts.requestHash,
                            correctAnswer: questions.answer,
                            explanation: questions.explanation,
                        })
                        .from(questionAttempts)
                        .innerJoin(questions, eq(questionAttempts.questionId, questions.id))
                        .where(
                            and(
                                eq(questionAttempts.userId, userId),
                                eq(questionAttempts.idempotencyKey, input.idempotencyKey),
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
                    return { status: 'replayed', attempt: toAttempt(existing) };
                }

                const [question] = await tx
                    .select({
                        answer: questions.answer,
                        explanation: questions.explanation,
                        selections: questions.selections,
                    })
                    .from(questions)
                    .where(
                        and(
                            eq(questions.id, input.questionId),
                            isNull(questions.deletedAt),
                            or(isNull(questions.ownerUserId), eq(questions.ownerUserId, userId)),
                        ),
                    )
                    .limit(1);
                if (!question) return { status: 'question_not_found' };
                if (!input.giveUp && (input.submittedAnswer === null || !question.selections.includes(input.submittedAnswer))) {
                    return { status: 'invalid_answer' };
                }
                const preparation = input.preparationId
                    ? (await tx.select({
                        id: questionPreparations.id,
                        status: questionPreparations.status,
                        penalty: questionPreparations.penalty,
                        questionId: questionRecommendations.questionId,
                    }).from(questionPreparations)
                        .innerJoin(questionRecommendations, eq(questionPreparations.recommendationId, questionRecommendations.id))
                        .where(and(
                            eq(questionPreparations.id, input.preparationId),
                            eq(questionPreparations.userId, userId),
                        )).limit(1).for('update'))[0]
                    : undefined;
                if (input.preparationId && (!preparation || preparation.status !== 'ready' || preparation.questionId !== input.questionId)) {
                    return { status: 'preparation_not_ready' };
                }

                const [created] = await tx
                    .insert(questionAttempts)
                    .values({
                        userId,
                        questionId: input.questionId,
                        submittedAnswer: input.submittedAnswer,
                        isGiveUp: input.giveUp,
                        isCorrect: !input.giveUp && input.submittedAnswer === question.answer,
                        solvedAt: input.solvedAt,
                        solveTimeSeconds: input.solveTime,
                        idempotencyKey: input.idempotencyKey,
                        requestHash: input.requestHash,
                    })
                    .onConflictDoNothing({
                        target: [questionAttempts.userId, questionAttempts.idempotencyKey],
                    })
                    .returning({
                        id: questionAttempts.id,
                        userId: questionAttempts.userId,
                        questionId: questionAttempts.questionId,
                        submittedAnswer: questionAttempts.submittedAnswer,
                        isGiveUp: questionAttempts.isGiveUp,
                        isCorrect: questionAttempts.isCorrect,
                        solvedAt: questionAttempts.solvedAt,
                        solveTimeSeconds: questionAttempts.solveTimeSeconds,
                    });
                if (created) {
                    if (input.submittedAnswer === question.answer) {
                        const [claim] = await tx
                            .insert(questionRewardClaims)
                            .values({
                                userId,
                                questionId: input.questionId,
                                questionAttemptId: created.id,
                            })
                            .onConflictDoNothing({
                                target: [questionRewardClaims.userId, questionRewardClaims.questionId],
                            })
                            .returning({ questionAttemptId: questionRewardClaims.questionAttemptId });

                        if (claim && input.rewardCoins > 0) {
                            const [account] = await tx
                                .select({ balance: coinAccounts.balance })
                                .from(coinAccounts)
                                .where(eq(coinAccounts.userId, userId))
                                .limit(1)
                                .for('update');
                            if (!account) {
                                throw new HttpError(
                                    404,
                                    'COIN_ACCOUNT_NOT_FOUND',
                                    'Coin account not found.',
                                );
                            }
                            const balanceAfter = account.balance + input.rewardCoins;
                            if (balanceAfter > 1_000_000_000) {
                                throw new HttpError(
                                    409,
                                    'COIN_BALANCE_LIMIT',
                                    'Coin balance limit reached.',
                                );
                            }

                            await tx
                                .update(coinAccounts)
                                .set({ balance: balanceAfter, updatedAt: input.solvedAt })
                                .where(eq(coinAccounts.userId, userId));
                            const [transaction] = await tx
                                .insert(coinTransactions)
                                .values({
                                    userId,
                                    amount: input.rewardCoins,
                                    type: 'reward',
                                    description: '문제 정답 보상',
                                    idempotencyKey: `question-reward:${created.id}`,
                                    sourceType: 'question_attempt_reward',
                                    sourceId: created.id,
                                    balanceAfter,
                                })
                                .returning({ id: coinTransactions.id });
                            if (!transaction) {
                                throw new Error('Question reward transaction insert returned no row.');
                            }
                            await tx.insert(questionAttemptRewards).values({
                                questionAttemptId: created.id,
                                coinTransactionId: transaction.id,
                            });
                        }
                    }
                    if (preparation) {
                        if (!input.giveUp && input.submittedAnswer === question.answer) {
                            const [account] = await tx.select({ balance: coinAccounts.balance })
                                .from(coinAccounts).where(eq(coinAccounts.userId, userId)).limit(1).for('update');
                            if (!account) throw new HttpError(404, 'COIN_ACCOUNT_NOT_FOUND', 'Coin account not found.');
                            const balanceAfter = account.balance + preparation.penalty;
                            if (balanceAfter > 1_000_000_000) {
                                throw new HttpError(409, 'COIN_BALANCE_LIMIT', 'Coin balance limit reached.');
                            }
                            await tx.update(coinAccounts).set({ balance: balanceAfter, updatedAt: input.solvedAt })
                                .where(eq(coinAccounts.userId, userId));
                            await tx.insert(coinTransactions).values({
                                userId, amount: preparation.penalty, type: 'refund',
                                description: '문제 정답 페널티 환불',
                                idempotencyKey: `preparation-correct:${preparation.id}`,
                                sourceType: 'preparation_correct', sourceId: preparation.id, balanceAfter,
                            });
                        }
                        await tx.update(questionPreparations)
                            .set({ status: 'settled', updatedAt: input.solvedAt })
                            .where(and(eq(questionPreparations.id, preparation.id), eq(questionPreparations.status, 'ready')));
                    }
                    return {
                        status: 'created',
                        attempt: toAttempt({
                            ...created,
                            correctAnswer: question.answer,
                            explanation: question.explanation,
                        }),
                    };
                }

                const concurrentExisting = await findExisting();
                if (!concurrentExisting) throw new Error('Idempotent attempt conflict was not found.');
                if (concurrentExisting.requestHash !== input.requestHash) {
                    return { status: 'idempotency_conflict' };
                }
                return { status: 'replayed', attempt: toAttempt(concurrentExisting) };
            });
        },
    };
}

export type QuestionRepository = ReturnType<typeof createQuestionRepository>;
