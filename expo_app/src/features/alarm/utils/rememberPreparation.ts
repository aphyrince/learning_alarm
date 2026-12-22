import type { QuestionPreparation } from '@/features/question/api/recommendations';
import { parseQuestion } from '@/features/question/api/schemas';
import {
    removePreparedQuestion,
    savePreparedQuestion,
} from '@/features/question/preparedQuestions';
import type Alarm from '../types/Alarm';
import { useAlarmStore } from '../hooks/useAlarmStore';
import { settingsKeyOf } from './preparation';

// 서버의 문제 준비 상태를 받을 때마다 기기에 저장된 문제를 맞춘다.
// 준비가 끝난 문제는 저장하고, 열린 준비가 없거나 실패했으면 지운다.
export async function rememberPreparation(
    userId: string,
    alarm: Alarm,
    preparation: QuestionPreparation | null,
): Promise<void> {
    if (preparation === null) {
        await removePreparedQuestion(userId, alarm.id);
        return;
    }
    if (preparation.status === 'failed' || preparation.status === 'cancelled') {
        await removePreparedQuestion(userId, alarm.id, preparation.preparationId);
        return;
    }
    const recommendation = preparation.recommendation;
    if (preparation.status !== 'ready' || recommendation?.status !== 'ready') return;
    if (recommendation.question === undefined) return;
    // 설정을 바꿔 이전 준비를 정리하거나 새로 요청하는 중이면 지금 받은 문제는 곧 쓸모없어진다.
    const pending = useAlarmStore.getState().pendingQuestionSyncByUser[userId]?.[alarm.id];
    if (pending?.action === 'cancel') return;
    if (pending?.alarm && settingsKeyOf(pending.alarm) !== settingsKeyOf(alarm)) return;
    await savePreparedQuestion(userId, alarm.id, {
        preparationId: preparation.preparationId,
        settingsKey: settingsKeyOf(alarm),
        question: parseQuestion(recommendation.question),
    });
}
