import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { buildApp } from '../dist/application.js';
import { HttpError } from '../dist/lib/http-error.js';
import { createQuestionService } from '../dist/modules/questions/service.js';

function createMemoryQuestionRepository() {
    const ownerId = randomUUID();
    const otherUserId = randomUUID();
    const publicQuestionId = randomUUID();
    const privateQuestionId = randomUUID();
    const createdAt = new Date('2026-01-02T03:04:05.000Z');
    const questionData = [
        {
            id: publicQuestionId,
            ownerUserId: null,
            topic: 'English',
            prompt: 'Vocabulary',
            question: 'Choose the closest meaning of “brief”.',
            selections: ['short', 'late', 'wide'],
            answer: 'short',
            explanation: 'Brief means short in duration or length.',
            difficulty: '보통',
            createdAt,
            deletedAt: null,
        },
        {
            id: privateQuestionId,
            ownerUserId: otherUserId,
            topic: 'Private',
            prompt: 'Private topic',
            question: 'Private question?',
            selections: ['yes', 'no'],
            answer: 'yes',
            explanation: 'Private explanation.',
            difficulty: '쉬움',
            createdAt,
            deletedAt: null,
        },
    ];
    const attempts = new Map();
    const rewardClaims = new Set();
    const rewardTransactions = [];
    const publicQuestion = (question) => ({
        id: question.id,
        topic: question.topic,
        prompt: question.prompt,
        question: question.question,
        selections: question.selections,
        difficulty: question.difficulty,
        createdAt: question.createdAt,
    });

    return {
        ownerId,
        otherUserId,
        publicQuestionId,
        privateQuestionId,
        rewardClaims,
        rewardTransactions,
        async list(userId, limit, skip) {
            return questionData
                .filter(
                    (question) =>
                        !question.deletedAt &&
                        (question.ownerUserId === null || question.ownerUserId === userId),
                )
                .slice(skip, skip + limit)
                .map(publicQuestion);
        },
        async getById(userId, questionId) {
            const question = questionData.find(
                (candidate) =>
                    candidate.id === questionId &&
                    !candidate.deletedAt &&
                    (candidate.ownerUserId === null || candidate.ownerUserId === userId),
            );
            return question ? publicQuestion(question) : null;
        },
        async listAttempts(userId, limit, skip) {
            return [...attempts.values()]
                .filter((attempt) => attempt.userId === userId)
                .sort((left, right) => right.solvedAt - left.solvedAt)
                .slice(skip, skip + limit);
        },
        async createAttempt(userId, input) {
            const key = `${userId}:${input.idempotencyKey}`;
            const existing = attempts.get(key);
            if (existing) {
                if (existing.requestHash !== input.requestHash) {
                    return { status: 'idempotency_conflict' };
                }
                return { status: 'replayed', attempt: existing };
            }
            const question = questionData.find(
                (candidate) =>
                    candidate.id === input.questionId &&
                    !candidate.deletedAt &&
                    (candidate.ownerUserId === null || candidate.ownerUserId === userId),
            );
            if (!question) return { status: 'question_not_found' };
            if (!question.selections.includes(input.submittedAnswer)) {
                return { status: 'invalid_answer' };
            }
            const attempt = {
                id: randomUUID(),
                userId,
                questionId: input.questionId,
                submittedAnswer: input.submittedAnswer,
                isCorrect: input.submittedAnswer === question.answer,
                solvedAt: input.solvedAt,
                solveTime: input.solveTime,
                correctAnswer: question.answer,
                explanation: question.explanation,
                requestHash: input.requestHash,
            };
            attempts.set(key, attempt);
            if (attempt.isCorrect && input.rewardCoins > 0) {
                const claimKey = `${userId}:${question.id}`;
                if (!rewardClaims.has(claimKey)) {
                    rewardClaims.add(claimKey);
                    rewardTransactions.push({ attemptId: attempt.id, amount: input.rewardCoins });
                }
            }
            return { status: 'created', attempt };
        },
    };
}

test('question endpoints hide answers, enforce ownership, and deduplicate attempts', async (t) => {
    const repository = createMemoryQuestionRepository();
    const service = createQuestionService(
        repository,
        () => new Date('2026-02-03T04:05:06.000Z'),
        25,
    );
    const app = buildApp({
        logger: false,
        authService: {
            async authenticate(token) {
                if (token === 'owner-token') return { userId: repository.ownerId, role: 'user' };
                if (token === 'other-token') return { userId: repository.otherUserId, role: 'user' };
                throw new HttpError(401, 'INVALID_SESSION', 'Invalid or expired session.');
            },
        },
        userService: {
            async getById() {
                throw new HttpError(404, 'USER_NOT_FOUND', 'User not found.');
            },
            async deleteAccount() {},
        },
        questionService: service,
    });
    t.after(() => app.close());

    const ownerHeaders = { authorization: 'Bearer owner-token' };
    const list = await app.inject({ method: 'GET', url: '/v1/questions?limit=20&skip=0', headers: ownerHeaders });
    assert.equal(list.statusCode, 200);
    assert.equal(list.json().length, 1);
    assert.equal('answer' in list.json()[0], false);
    assert.equal('explanation' in list.json()[0], false);

    const question = await app.inject({
        method: 'GET',
        url: `/questions/${repository.publicQuestionId}`,
        headers: ownerHeaders,
    });
    assert.equal(question.statusCode, 200);
    assert.equal('answer' in question.json(), false);
    const hiddenPrivateQuestion = await app.inject({
        method: 'GET',
        url: `/v1/questions/${repository.privateQuestionId}`,
        headers: ownerHeaders,
    });
    assert.equal(hiddenPrivateQuestion.statusCode, 404);

    const payload = {
        userId: repository.ownerId,
        questionId: repository.publicQuestionId,
        submittedAnswer: 'short',
        solvedAt: '2026-02-03T04:05:00.000Z',
        solveTime: 42,
    };
    const created = await app.inject({
        method: 'POST',
        url: '/question-attempts',
        headers: ownerHeaders,
        payload,
    });
    assert.equal(created.statusCode, 201);
    assert.equal(created.json().isCorrect, true);
    assert.equal(created.json().userId, repository.ownerId);

    const replay = await app.inject({
        method: 'POST',
        url: '/v1/question-attempts',
        headers: ownerHeaders,
        payload,
    });
    assert.equal(replay.statusCode, 200);
    assert.equal(replay.json().id, created.json().id);

    const idempotencyConflict = await app.inject({
        method: 'POST',
        url: '/v1/question-attempts',
        headers: ownerHeaders,
        payload: {
            requestId: 'attempt-key-001',
            questionId: repository.publicQuestionId,
            submittedAnswer: 'short',
            solveTime: 42,
        },
    });
    assert.equal(idempotencyConflict.statusCode, 201);
    const conflictingReplay = await app.inject({
        method: 'POST',
        url: '/v1/question-attempts',
        headers: ownerHeaders,
        payload: {
            requestId: 'attempt-key-001',
            questionId: repository.publicQuestionId,
            submittedAnswer: 'late',
            solveTime: 42,
        },
    });
    assert.equal(conflictingReplay.statusCode, 409);

    const wrongAttempt = await app.inject({
        method: 'POST',
        url: '/v1/question-attempts',
        headers: ownerHeaders,
        payload: {
            requestId: 'attempt-key-002',
            questionId: repository.publicQuestionId,
            submittedAnswer: 'late',
            solveTime: 42,
        },
    });
    assert.equal(wrongAttempt.statusCode, 201);
    assert.equal(wrongAttempt.json().isCorrect, false);
    assert.equal(wrongAttempt.json().correctAnswer, 'short');
    assert.match(wrongAttempt.json().explanation, /Brief means short/);

    const invalidSelection = await app.inject({
        method: 'POST',
        url: '/question-attempts',
        headers: ownerHeaders,
        payload: {
            questionId: repository.publicQuestionId,
            submittedAnswer: 'not an option',
            solveTime: 1,
        },
    });
    assert.equal(invalidSelection.statusCode, 400);

    const mismatchedOwner = await app.inject({
        method: 'POST',
        url: '/question-attempts',
        headers: ownerHeaders,
        payload: { ...payload, userId: repository.otherUserId },
    });
    assert.equal(mismatchedOwner.statusCode, 404);
    const attempts = await app.inject({
        method: 'GET',
        url: `/v1/question-attempts?userId=${repository.ownerId}`,
        headers: ownerHeaders,
    });
    assert.equal(attempts.statusCode, 200);
    assert.equal(attempts.json().length, 3);
    assert.ok(attempts.json().every((attempt) => attempt.correctAnswer === 'short'));
    assert.ok(attempts.json().every((attempt) => attempt.explanation.length > 0));
    assert.equal(repository.rewardTransactions.length, 1);
    assert.equal(repository.rewardTransactions[0].amount, 25);
});
