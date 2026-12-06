import { and, desc, eq, exists, isNotNull, or, sql } from 'drizzle-orm';
import type { AppDatabase } from '../../db/client.js';
import {
    alarmSessions,
    questionAttempts,
    questionRecommendations,
    questions,
} from '../../db/schema/questions.js';

type QuestionReader = Pick<AppDatabase, 'select'>;

export async function readQuestionHistory(reader: QuestionReader, userId: string) {
    return reader
        .select({ question: questions.question, prompt: questions.prompt })
        .from(questions)
        .where(
            or(
                and(eq(questions.ownerUserId, userId), isNotNull(questions.generationJobId)),
                exists(
                    reader.select({ id: questionRecommendations.id }).from(questionRecommendations)
                        .where(and(
                            eq(questionRecommendations.userId, userId),
                            eq(questionRecommendations.questionId, questions.id),
                        )),
                ),
                exists(
                    reader.select({ id: questionAttempts.id }).from(questionAttempts)
                        .where(and(
                            eq(questionAttempts.userId, userId),
                            eq(questionAttempts.questionId, questions.id),
                        )),
                ),
                exists(
                    reader.select({ id: alarmSessions.id }).from(alarmSessions)
                        .where(and(
                            eq(alarmSessions.userId, userId),
                            eq(alarmSessions.questionId, questions.id),
                        )),
                ),
            ),
        )
        .orderBy(desc(sql`greatest(
            ${questions.createdAt},
            (select max(${questionRecommendations.createdAt}) from ${questionRecommendations}
                where ${questionRecommendations.userId} = ${userId} and ${questionRecommendations.questionId} = ${questions.id}),
            (select max(${questionAttempts.solvedAt}) from ${questionAttempts}
                where ${questionAttempts.userId} = ${userId} and ${questionAttempts.questionId} = ${questions.id}),
            (select max(${alarmSessions.startedAt}) from ${alarmSessions}
                where ${alarmSessions.userId} = ${userId} and ${alarmSessions.questionId} = ${questions.id})
        )`), desc(questions.id));
}

function normalizeQuestion(question: string): string {
    return question.normalize('NFKC').toLowerCase().replace(/[\s.,!?'"“”‘’。？！,，]+/gu, '');
}

export function isSimilarQuestion(question: string, previous: string): boolean {
    const left = normalizeQuestion(question);
    const right = normalizeQuestion(previous);
    if (left === right) return true;
    if (left.length < 20 || right.length < 20) return false;
    if (Math.min(left.length, right.length) / Math.max(left.length, right.length) < 0.9) {
        return false;
    }
    const pairs = (value: string) => {
        const counts = new Map<string, number>();
        for (let i = 0; i < value.length - 1; i += 1) {
            const pair = value.slice(i, i + 2);
            counts.set(pair, (counts.get(pair) ?? 0) + 1);
        }
        return counts;
    };
    const leftPairs = pairs(left);
    const rightPairs = pairs(right);
    let common = 0;
    for (const [pair, count] of leftPairs) {
        common += Math.min(count, rightPairs.get(pair) ?? 0);
    }
    return (2 * common) / (left.length + right.length - 2) >= 0.92;
}
