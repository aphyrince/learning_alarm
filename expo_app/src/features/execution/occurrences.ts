import AsyncStorage from '@react-native-async-storage/async-storage';
import { z } from 'zod';
import type Alarm from '@/features/alarm/types/Alarm';
import type Question from '@/features/question/types/Question';
import type { ExecutionOutcome } from './hooks/useExecutionStore';

const questionSchema = z.object({
    id: z.string(), topic: z.string(), prompt: z.string(), question: z.string(),
    selections: z.array(z.string()), difficulty: z.string(), createdAt: z.string(),
});
const submissionSchema = z.object({
    questionId: z.string(), submittedAnswer: z.string().nullable(), giveUp: z.boolean().optional(),
    solvedAt: z.string(), solveTime: z.number(), requestId: z.string(),
    preparationId: z.string().uuid().optional(),
});
const scoredSchema = z.object({
    isCorrect: z.boolean(), correctAnswer: z.string().min(1), explanation: z.string().min(1),
});
const resultSchema = z.object({
    alarmId: z.string(), question: questionSchema.extend({ answer: z.string(), explanation: z.string() }),
    result: z.enum(['correct', 'wrong', 'giveup']), submittedAnswer: z.string().nullable(),
    solveTime: z.number(), deducted: z.number(),
});
const occurrenceSchema = z.object({
    occurrenceId: z.string().min(1), alarmId: z.string().min(1), userId: z.string().min(1),
    triggeredAt: z.number(), state: z.enum([
        'ringing', 'stopped', 'solving', 'submitting', 'submitted', 'result_saved',
        'completed', 'insufficient_coins', 'cancelled',
    ]),
    dismissed: z.boolean(), updatedAt: z.number(),
    studyPrompt: z.string(), difficulty: z.string(), customDifficulty: z.string().optional(),
    challengePercent: z.number(),
    generationRequestId: z.string().uuid(), submissionRequestId: z.string().uuid(),
    preparationId: z.string().uuid().optional(),
    startedAt: z.number().optional(), completedAt: z.number().optional(),
    question: questionSchema.optional(), selected: z.string().nullable().optional(),
    submission: submissionSchema.optional(),
    scored: scoredSchema.optional(), result: resultSchema.optional(), resultViewedAt: z.number().optional(),
    silencedAt: z.number().optional(), // 로컬 알림으로 울린 알람을 끈 시각
}).transform((item) => {
    if (item.dismissed && item.state === 'stopped') return { ...item, state: 'insufficient_coins' as const };
    if (item.state === 'solving' && item.submission) return { ...item, state: 'submitting' as const };
    return item;
});
const finishedStates: string[] = ['completed', 'insufficient_coins', 'cancelled', 'result_saved'];
const solvingStates: string[] = ['solving', 'submitting', 'submitted'];
const collectionSchema = z.record(z.string(), occurrenceSchema);
export type ExecutionOccurrence = z.infer<typeof occurrenceSchema>;
export type SavedSubmission = z.infer<typeof submissionSchema>;
export type SavedScore = z.infer<typeof scoredSchema>;

// 문제 풀이가 끝나 알람을 꺼도 되는 상태.
export const isFinished = (item: ExecutionOccurrence) => item.dismissed || finishedStates.includes(item.state);
export const isSolving = (item: ExecutionOccurrence) => !item.dismissed && solvingStates.includes(item.state);

const key = 'LEARNING_ALARM_OCCURRENCES_V1';
let queue: Promise<void> = Promise.resolve();

function serialized<T>(operation: () => Promise<T>): Promise<T> {
    const result = queue.then(operation);
    queue = result.then(() => undefined, () => undefined);
    return result;
}

async function readAll() {
    const stored = await AsyncStorage.getItem(key);
    return stored === null ? {} : collectionSchema.parse(JSON.parse(stored));
}

export function listOccurrences(userId: string): Promise<ExecutionOccurrence[]> {
    return serialized(async () => Object.values(await readAll())
        .filter((item) => item.userId === userId)
        .sort((a, b) => a.triggeredAt - b.triggeredAt || a.occurrenceId.localeCompare(b.occurrenceId)));
}

export function getOccurrence(occurrenceId: string): Promise<ExecutionOccurrence | undefined> {
    return serialized(async () => (await readAll())[occurrenceId]);
}

function updateOccurrence(
    occurrenceId: string,
    change: (previous: ExecutionOccurrence | undefined) => ExecutionOccurrence,
): Promise<ExecutionOccurrence> {
    return serialized(async () => {
        const all = await readAll();
        const updated = occurrenceSchema.parse(change(all[occurrenceId]));
        all[occurrenceId] = updated;
        await AsyncStorage.setItem(key, JSON.stringify(all));
        return updated;
    });
}

function saveOccurrence(
    occurrenceId: string, alarm: Alarm, triggeredAt: number,
    generationRequestId: string, submissionRequestId: string,
    state: 'ringing' | 'stopped',
): Promise<ExecutionOccurrence> {
    return updateOccurrence(occurrenceId, (previous) => {
        if (previous) {
            if (previous.alarmId !== alarm.id || previous.userId !== alarm.userId) {
                throw new Error('Occurrence belongs to a different alarm or user.');
            }
            return state === 'stopped' && previous.state === 'ringing'
                ? { ...previous, state: 'stopped', updatedAt: Date.now() } : previous;
        }
        return {
            occurrenceId, alarmId: alarm.id, userId: alarm.userId, triggeredAt,
            state, dismissed: false, updatedAt: Date.now(),
            studyPrompt: alarm.studyPrompt, difficulty: alarm.difficulty,
            ...(alarm.customDifficulty ? { customDifficulty: alarm.customDifficulty } : {}),
            challengePercent: alarm.challengePercent ?? 0, generationRequestId, submissionRequestId,
        };
    });
}

export function saveStopped(
    occurrenceId: string, alarm: Alarm, triggeredAt: number,
    generationRequestId: string, submissionRequestId: string,
): Promise<ExecutionOccurrence> {
    return saveOccurrence(occurrenceId, alarm, triggeredAt, generationRequestId, submissionRequestId, 'stopped');
}

export function saveRinging(
    occurrenceId: string, alarm: Alarm, triggeredAt: number,
    generationRequestId: string, submissionRequestId: string,
): Promise<ExecutionOccurrence> {
    return saveOccurrence(occurrenceId, alarm, triggeredAt, generationRequestId, submissionRequestId, 'ringing');
}

function requireActive(previous: ExecutionOccurrence | undefined): ExecutionOccurrence {
    if (!previous || isFinished(previous)) {
        throw new Error('Occurrence is not active.');
    }
    return previous;
}

export function markSilenced(occurrenceId: string): Promise<ExecutionOccurrence> {
    return updateOccurrence(occurrenceId, (previous) => {
        if (!previous) throw new Error('Occurrence not found.');
        return { ...previous, silencedAt: previous.silencedAt ?? Date.now() };
    });
}

export function beginSolving(occurrenceId: string): Promise<ExecutionOccurrence> {
    return updateOccurrence(occurrenceId, (previous) => {
        const current = requireActive(previous);
        if (current.state === 'solving') return current;
        if (current.state !== 'stopped') throw new Error('Occurrence has not been stopped.');
        return { ...current, state: 'solving', updatedAt: Date.now() };
    });
}

export function dismissOccurrence(occurrenceId: string): Promise<ExecutionOccurrence> {
    return updateOccurrence(occurrenceId, (previous) => {
        if (previous?.state === 'insufficient_coins') return previous;
        const current = requireActive(previous);
        if (current.state !== 'stopped') throw new Error('Only stopped occurrences can be dismissed.');
        return { ...current, state: 'insufficient_coins', dismissed: true, updatedAt: Date.now() };
    });
}

export function cancelOccurrence(occurrenceId: string): Promise<ExecutionOccurrence> {
    return updateOccurrence(occurrenceId, (previous) => {
        const current = requireActive(previous);
        if (!['stopped', 'solving'].includes(current.state) || current.question) {
            throw new Error('Only occurrences without a question can be cancelled.');
        }
        return { ...current, state: 'cancelled', dismissed: true, updatedAt: Date.now() };
    });
}

export function saveQuestion(occurrenceId: string, question: Question, preparationId?: string): Promise<ExecutionOccurrence> {
    return updateOccurrence(occurrenceId, (previous) => {
        const current = requireActive(previous);
        if (current.state !== 'solving') throw new Error('Occurrence is not solving.');
        if (current.question && current.question.id !== question.id) throw new Error('Occurrence question changed.');
        const { answer: _answer, explanation: _explanation, ...safeQuestion } = question;
        return {
            ...current, question: { ...safeQuestion, createdAt: question.createdAt.toISOString() },
            ...(preparationId === undefined ? {} : { preparationId }),
            startedAt: current.startedAt ?? Date.now(), updatedAt: Date.now(),
        };
    });
}

export function saveSelection(occurrenceId: string, selected: string): Promise<ExecutionOccurrence> {
    return updateOccurrence(occurrenceId, (previous) => {
        const current = requireActive(previous);
        if (current.state !== 'solving' || !current.question || current.submission ||
            !current.question.selections.includes(selected)) throw new Error('Invalid selection.');
        return { ...current, selected, updatedAt: Date.now() };
    });
}

export function saveSubmission(occurrenceId: string, submission: SavedSubmission): Promise<ExecutionOccurrence> {
    return updateOccurrence(occurrenceId, (previous) => {
        const current = requireActive(previous);
        if (!solvingStates.includes(current.state) || current.question?.id !== submission.questionId ||
            current.submissionRequestId !== submission.requestId) throw new Error('Invalid occurrence submission.');
        if (current.submission && JSON.stringify(current.submission) !== JSON.stringify(submission)) {
            throw new Error('Occurrence was already submitted with different data.');
        }
        return { ...current, state: current.state === 'solving' ? 'submitting' : current.state, submission, updatedAt: Date.now() };
    });
}

export function replaceGenerationRequest(occurrenceId: string, requestId: string): Promise<ExecutionOccurrence> {
    return updateOccurrence(occurrenceId, (previous) => {
        const current = requireActive(previous);
        if (!['stopped', 'solving'].includes(current.state) || current.question) throw new Error('Occurrence already has a question.');
        return { ...current, generationRequestId: requestId, updatedAt: Date.now() };
    });
}

export function completeOccurrence(occurrenceId: string): Promise<ExecutionOccurrence> {
    return updateOccurrence(occurrenceId, (previous) => {
        if (!previous) throw new Error('Occurrence not found.');
        if (previous.state === 'completed') return previous;
        if (previous.state !== 'result_saved' || !previous.result) throw new Error('Occurrence result has not been saved.');
        return { ...previous, state: 'completed', completedAt: Date.now(), updatedAt: Date.now() };
    });
}

export function saveScore(occurrenceId: string, scored: SavedScore): Promise<ExecutionOccurrence> {
    return updateOccurrence(occurrenceId, (previous) => {
        const current = requireActive(previous);
        if (!['submitting', 'submitted'].includes(current.state) || !current.submission) {
            throw new Error('Occurrence has not been submitted.');
        }
        if (current.scored && JSON.stringify(current.scored) !== JSON.stringify(scored)) {
            throw new Error('Occurrence score changed.');
        }
        return { ...current, state: 'submitted', scored, updatedAt: Date.now() };
    });
}

export function saveResult(occurrenceId: string, result: ExecutionOutcome): Promise<ExecutionOccurrence> {
    return updateOccurrence(occurrenceId, (previous) => {
        if (!previous || !['submitted', 'result_saved', 'completed'].includes(previous.state) || !previous.scored ||
            previous.alarmId !== result.alarmId || previous.question?.id !== result.question.id ||
            !result.question.answer || !result.question.explanation) throw new Error('Invalid occurrence result.');
        const saved = resultSchema.parse({
            ...result, question: { ...result.question, createdAt: result.question.createdAt.toISOString() },
        });
        if (previous.result && JSON.stringify(previous.result) !== JSON.stringify(saved)) throw new Error('Occurrence result changed.');
        if (previous.state === 'completed') return previous;
        return { ...previous, state: 'result_saved', result: saved, updatedAt: Date.now() };
    });
}

export function restoreOutcome(record: ExecutionOccurrence): ExecutionOutcome {
    if (!record.result) throw new Error('Occurrence result is unavailable.');
    return { ...record.result, question: { ...record.result.question, createdAt: new Date(record.result.question.createdAt) } };
}

export function acknowledgeResult(occurrenceId: string): Promise<ExecutionOccurrence> {
    return updateOccurrence(occurrenceId, (previous) => {
        if (!previous || previous.state !== 'completed') throw new Error('Occurrence is not complete.');
        if (previous.resultViewedAt) return previous;
        if (!previous.result) throw new Error('Occurrence result is unavailable.');
        return { ...previous, result: undefined, scored: undefined, resultViewedAt: Date.now(), updatedAt: Date.now() };
    });
}
