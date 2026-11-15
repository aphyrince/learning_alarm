import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { assertOwner, requireAdmin } from '../plugins/authenticate.js';
import { Question } from '../schemas/question.js';
import { QuestionAttempt } from '../schemas/questionAttempt.js';
import { User } from '../schemas/user.js';
import { date, id, pageQuery, params, text, userPageQuery } from '../utils/validation.js';

const questionBody = z
    .object({
        topic: text,
        prompt: text,
        question: text,
        selections: z.array(text).min(2),
        answer: text,
        explanation: text,
        difficulty: text,
    })
    .strict()
    .refine((value) => value.selections.includes(value.answer), {
        message: 'answer must be one of the selections',
        path: ['answer'],
    });
const attemptBody = z
    .object({
        userId: id,
        questionId: id,
        submittedAnswer: text,
        solvedAt: date,
        solveTime: z.number().finite().min(0),
    })
    .strict();

export const questionRoutes: FastifyPluginAsync = async (app) => {
    app.get('/questions', async (request) => {
        const { limit, skip } = pageQuery.parse(request.query);
        return Question.find()
            .sort({ createdAt: -1, _id: -1 })
            .skip(skip)
            .limit(limit);
    });
    app.get('/questions/:id', async (request, reply) => {
        const { id: questionId } = params.parse(request.params);
        const question = await Question.findById(questionId);
        return (
            question ?? reply.code(404).send({ error: 'Question not found' })
        );
    });
    // 문제 등록은 관리자 전용이다.
    app.post('/questions', { onRequest: requireAdmin }, async (request, reply) => {
        const question = await Question.create(
            questionBody.parse(request.body),
        );
        return reply.code(201).send(question);
    });

    app.get('/question-attempts', async (request) => {
        const { userId, limit, skip } = userPageQuery.parse(request.query);
        assertOwner(request, userId);
        return QuestionAttempt.find({ userId })
            .sort({ solvedAt: -1, _id: -1 })
            .skip(skip)
            .limit(limit);
    });
    app.post('/question-attempts', async (request, reply) => {
        const body = attemptBody.parse(request.body);
        assertOwner(request, body.userId);
        const [user, question] = await Promise.all([
            User.findById(body.userId),
            Question.findById(body.questionId),
        ]);
        if (!user || !question)
            return reply
                .code(404)
                .send({ error: 'User or question not found' });
        if (!question.selections.includes(body.submittedAnswer)) {
            return reply
                .code(400)
                .send({
                    error: 'submittedAnswer must be one of the selections',
                });
        }
        // 정오 여부는 클라이언트가 보낸 값이 아니라 저장된 정답으로 계산한다.
        const attempt = await QuestionAttempt.create({
            ...body,
            isCorrect: body.submittedAnswer === question.answer,
        });
        return reply.code(201).send(attempt);
    });
};
