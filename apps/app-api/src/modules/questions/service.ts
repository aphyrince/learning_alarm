import { createHash } from 'node:crypto';
import { HttpError } from '../../lib/http-error.js';
import type { QuestionRepository } from './repository.js';
import type { CreateAttemptInput } from './schemas.js';

export function createQuestionService(
    repository: QuestionRepository,
    now: () => Date = () => new Date(),
    rewardCoins = 0,
) {
    return {
        list(userId: string, limit: number, skip: number) {
            return repository.list(userId, limit, skip);
        },

        async getById(userId: string, questionId: string) {
            const question = await repository.getById(userId, questionId);
            if (!question) throw new HttpError(404, 'QUESTION_NOT_FOUND', 'Question not found.');
            return question;
        },

        listAttempts(userId: string, limit: number, skip: number) {
            return repository.listAttempts(userId, limit, skip);
        },

        async createAttempt(userId: string, input: CreateAttemptInput) {
            const requestHash = createHash('sha256')
                .update(
                    JSON.stringify({
                        questionId: input.questionId,
                        preparationId: input.preparationId ?? null,
                        submittedAnswer: input.submittedAnswer,
                        solvedAt: input.solvedAt ?? null,
                        solveTime: input.solveTime,
                        ...(input.giveUp === true ? { giveUp: true } : {}),
                    }),
                )
                .digest('hex');
            const idempotencyKey = input.requestId ?? `legacy-${requestHash}`;
            const result = await repository.createAttempt(userId, {
                questionId: input.questionId,
                ...(input.preparationId === undefined ? {} : { preparationId: input.preparationId }),
                submittedAnswer: input.submittedAnswer ?? null,
                giveUp: input.giveUp === true,
                solveTime: input.solveTime,
                solvedAt: now(),
                idempotencyKey,
                requestHash,
                rewardCoins,
            });

            if (result.status === 'question_not_found') {
                throw new HttpError(404, 'QUESTION_NOT_FOUND', 'Question not found.');
            }
            if (result.status === 'invalid_answer') {
                throw new HttpError(400, 'INVALID_ANSWER', 'Submitted answer is not a valid selection.');
            }
            if (result.status === 'preparation_not_ready') {
                throw new HttpError(409, 'PREPARATION_NOT_READY', 'Prepared question is no longer available.');
            }
            if (result.status === 'idempotency_conflict') {
                throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'Request ID was already used with different data.');
            }
            return result;
        },
    };
}

export type QuestionService = ReturnType<typeof createQuestionService>;
