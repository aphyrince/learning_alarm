import mongoose, { Schema } from 'mongoose';

const options = {
    versionKey: false as const,
    toJSON: {
        transform(_doc: unknown, ret: Record<string, unknown>) {
            ret.id = String(ret._id);
            delete ret._id;
            return ret;
        },
    },
};
const requiredString = { type: String, required: true };
const requiredDate = { type: Date, required: true };
const createdAt = { type: Date, required: true, default: Date.now };

export const User = mongoose.model('User', new Schema({
    name: requiredString, email: String, createdAt,
}, options), 'user');

export const Question = mongoose.model('Question', new Schema({
    topic: requiredString, prompt: requiredString, question: requiredString,
    selections: { type: [String], required: true }, answer: requiredString,
    explanation: requiredString, difficulty: requiredString, createdAt,
}, options), 'question');

export const Notice = mongoose.model('Notice', new Schema({
    title: requiredString, content: requiredString, createdAt,
    isPinned: { type: Boolean, required: true },
}, options), 'notice');

export const QuestionAttempt = mongoose.model('QuestionAttempt', new Schema({
    userId: requiredString, questionId: requiredString, submittedAnswer: requiredString,
    isCorrect: { type: Boolean, required: true }, solvedAt: requiredDate,
    solveTime: { type: Number, required: true, min: 0 },
}, options), 'question_attempt');

export const AlarmHistory = mongoose.model('AlarmHistory', new Schema({
    alarmId: requiredString, userId: requiredString, questionId: requiredString,
    result: requiredString, startedAt: requiredDate, completedAt: requiredDate,
}, options), 'alarm_history');

// CoinAccount has no id in the app's data type.
export const CoinAccount = mongoose.model('CoinAccount', new Schema({
    userId: requiredString, balance: { type: Number, required: true },
}, {
    versionKey: false,
    toJSON: {
        transform(_doc: unknown, ret: Record<string, unknown>) {
            delete ret._id;
            return ret;
        },
    },
}), 'coin_account');

export const CoinTransaction = mongoose.model('CoinTransaction', new Schema({
    userId: requiredString, amount: { type: Number, required: true },
    type: requiredString, description: requiredString, createdAt,
}, options), 'coin_transaction');

export const Payment = mongoose.model('Payment', new Schema({
    userId: requiredString, productId: requiredString, amount: { type: Number, required: true },
    status: requiredString, transactionId: requiredString, createdAt,
}, options), 'payment');
