import { getAttempts } from './api/attempts';
import { getQuestions } from './api/questions';
import {
    hasRecord,
    isFullySynced,
    loadRecords,
    markFullySynced,
    saveRecords,
    useRecordStore,
} from './records';
import type Question from './types/Question';

const PAGE_SIZE = 50;

// 서버의 풀이 중 기기에 없는 것만 받아 저장한다. 다른 기기에서 푼 문제나
// 이 기능이 생기기 전에 푼 문제가 여기서 채워진다.
export async function syncRecords(userId: string): Promise<void> {
    await loadRecords(userId);
    const fullySynced = await isFullySynced(userId);
    const questions = new Map<string, Question>();
    let questionSkip: number | null = 0;

    // 문제 목록을 필요한 문제가 모두 나올 때까지만 받는다.
    const fetchQuestions = async (ids: string[]) => {
        while (questionSkip !== null && ids.some((id) => !questions.has(id))) {
            const page = await getQuestions(PAGE_SIZE, questionSkip);
            for (const question of page) questions.set(question.id, question);
            questionSkip = page.length < PAGE_SIZE ? null : questionSkip + PAGE_SIZE;
        }
    };

    for (let skip = 0; ; skip += PAGE_SIZE) {
        // 최근 풀이부터 온다.
        const attempts = await getAttempts(PAGE_SIZE, skip);
        const missing = attempts.filter((attempt) => !hasRecord(userId, attempt));
        const saved = useRecordStore.getState().recordsByUser[userId] ?? {};
        for (const { questionId } of missing) {
            const question = saved[questionId]?.question;
            if (question) questions.set(questionId, question);
        }
        await fetchQuestions(missing.map((attempt) => attempt.questionId));
        await saveRecords(
            userId,
            missing.flatMap((attempt) => {
                const question = questions.get(attempt.questionId);
                return question ? [{ question, attempt }] : [];
            }),
        );
        if (attempts.length < PAGE_SIZE) break;
        // 예전 기록을 모두 받은 적이 있으면, 이미 아는 풀이만 있는 쪽에서 멈춘다.
        if (fullySynced && missing.length === 0) return;
    }
    if (!fullySynced) await markFullySynced(userId);
}
