import Fastify from 'fastify';
import mongoose from 'mongoose';
import { z, ZodError } from 'zod';
import { AlarmHistory, CoinAccount, CoinTransaction, Notice, Payment, Question, QuestionAttempt, User } from './models.js';

const id = z.string().regex(/^[0-9a-fA-F]{24}$/).transform((value) => value.toLowerCase());
const text = z.string().trim().min(1);
const date = z.iso.datetime({ offset: true });
const userQuery = z.object({ userId: id }).strict();
const params = z.object({ id }).strict();
const page = {
    limit: z.coerce.number().int().min(1).max(100).default(50),
    skip: z.coerce.number().int().min(0).default(0),
};
const pageQuery = z.object(page).strict();
const userPageQuery = z.object({ userId: id, ...page }).strict();
const userBody = z.object({ name: text, email: z.email().optional() }).strict();
const questionBody = z.object({
    topic: text, prompt: text, question: text,
    selections: z.array(text).min(2), answer: text, explanation: text, difficulty: text,
}).strict().refine((value) => value.selections.includes(value.answer), {
    message: 'answer must be one of the selections',
    path: ['answer'],
});
const noticeBody = z.object({ title: text, content: text, isPinned: z.boolean() }).strict();
const attemptBody = z.object({
    userId: id, questionId: id, submittedAnswer: text,
    solvedAt: date, solveTime: z.number().finite().min(0),
}).strict();
const historyBody = z.object({
    alarmId: text, userId: id, questionId: id, result: text,
    startedAt: date, completedAt: date,
}).strict().refine((value) => Date.parse(value.completedAt) >= Date.parse(value.startedAt), {
    message: 'completedAt must not be before startedAt',
    path: ['completedAt'],
});

export function buildApp() {
    const app = Fastify({ logger: true });

    app.setErrorHandler((error, request, reply) => {
        if (error instanceof ZodError) {
            return reply.code(400).send({ error: 'Invalid request', details: error.issues });
        }
        if (error instanceof mongoose.Error.ValidationError || error instanceof mongoose.Error.CastError) {
            return reply.code(400).send({ error: 'Invalid data' });
        }
        if (error instanceof Error && 'statusCode' in error && typeof error.statusCode === 'number' && error.statusCode < 500) {
            return reply.code(error.statusCode).send({ error: error.message });
        }
        request.log.error({ err: error }, 'Request failed');
        return reply.code(500).send({ error: 'Internal server error' });
    });

    app.get('/health', async () => ({ status: 'ok' }));

    app.post('/users', async (request, reply) => {
        const { name, email } = userBody.parse(request.body);
        const user = await User.create({ name, ...(email === undefined ? {} : { email }) });
        return reply.code(201).send(user);
    });
    app.get('/users/:id', async (request, reply) => {
        const { id: userId } = params.parse(request.params);
        const user = await User.findById(userId);
        return user ?? reply.code(404).send({ error: 'User not found' });
    });

    app.get('/questions', async (request) => {
        const { limit, skip } = pageQuery.parse(request.query);
        return Question.find().sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit);
    });
    app.get('/questions/:id', async (request, reply) => {
        const { id: questionId } = params.parse(request.params);
        const question = await Question.findById(questionId);
        return question ?? reply.code(404).send({ error: 'Question not found' });
    });
    app.post('/questions', async (request, reply) => {
        const question = await Question.create(questionBody.parse(request.body));
        return reply.code(201).send(question);
    });

    app.get('/notices', async (request) => {
        const { limit, skip } = pageQuery.parse(request.query);
        return Notice.find().sort({ isPinned: -1, createdAt: -1, _id: -1 }).skip(skip).limit(limit);
    });
    app.get('/notices/:id', async (request, reply) => {
        const { id: noticeId } = params.parse(request.params);
        const notice = await Notice.findById(noticeId);
        return notice ?? reply.code(404).send({ error: 'Notice not found' });
    });
    app.post('/notices', async (request, reply) => {
        const notice = await Notice.create(noticeBody.parse(request.body));
        return reply.code(201).send(notice);
    });

    app.get('/question-attempts', async (request) => {
        const { userId, limit, skip } = userPageQuery.parse(request.query);
        return QuestionAttempt.find({ userId }).sort({ solvedAt: -1, _id: -1 }).skip(skip).limit(limit);
    });
    app.post('/question-attempts', async (request, reply) => {
        const body = attemptBody.parse(request.body);
        const [user, question] = await Promise.all([User.findById(body.userId), Question.findById(body.questionId)]);
        if (!user || !question) return reply.code(404).send({ error: 'User or question not found' });
        if (!question.selections.includes(body.submittedAnswer)) {
            return reply.code(400).send({ error: 'submittedAnswer must be one of the selections' });
        }
        const attempt = await QuestionAttempt.create({
            ...body, isCorrect: body.submittedAnswer === question.answer,
        });
        return reply.code(201).send(attempt);
    });

    app.get('/alarm-history', async (request) => {
        const { userId, limit, skip } = userPageQuery.parse(request.query);
        return AlarmHistory.find({ userId }).sort({ startedAt: -1, _id: -1 }).skip(skip).limit(limit);
    });
    app.post('/alarm-history', async (request, reply) => {
        const body = historyBody.parse(request.body);
        const [user, question] = await Promise.all([User.exists({ _id: body.userId }), Question.exists({ _id: body.questionId })]);
        if (!user || !question) return reply.code(404).send({ error: 'User or question not found' });
        const history = await AlarmHistory.create(body);
        return reply.code(201).send(history);
    });

    app.get('/coin-account', async (request, reply) => {
        const { userId } = userQuery.parse(request.query);
        const account = await CoinAccount.findOne({ userId });
        return account ?? reply.code(404).send({ error: 'Coin account not found' });
    });
    app.get('/coin-transactions', async (request) => {
        const { userId, limit, skip } = userPageQuery.parse(request.query);
        return CoinTransaction.find({ userId }).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit);
    });
    app.get('/payments', async (request) => {
        const { userId, limit, skip } = userPageQuery.parse(request.query);
        return Payment.find({ userId }).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit);
    });

    return app;
}
