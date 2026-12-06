import { useQuery } from '@tanstack/react-query';
import { freshQuery } from '@/lib/storage/freshQuery';
import {
    getQuestionPreparation,
    preparationKeys,
    type QuestionPreparation,
} from '@/features/question/api/recommendations';
import type Alarm from '../types/Alarm';
import { prepareHoursOf, prepareTimingOf, settingsKeyOf } from '../utils/preparation';
import { useAlarmStore, type PendingQuestionSync } from './useAlarmStore';

export type PreparationTone = 'success' | 'progress' | 'danger' | 'muted';

export interface PreparationBadge {
    label: string;
    detail?: string;
    tone: PreparationTone;
}

// 알람 카드에 보여 줄 문제 준비 상태. 서버 상태와 기기에 대기 중인 요청을 함께 본다.
export function describePreparation(
    alarm: Alarm,
    pending: PendingQuestionSync | undefined,
    server: QuestionPreparation | null | undefined,
): PreparationBadge | null {
    if (!alarm.isEnabled) return null;
    if (pending && pending.action !== 'cancel') {
        if (pending.failure === 'balance') {
            return { label: '준비 실패', detail: '코인이 부족해요', tone: 'danger' };
        }
        if (pending.failure)
            return { label: '준비 실패', detail: '다시 시도할게요', tone: 'danger' };
        return { label: '준비 중', tone: 'progress' };
    }
    // 정리하려고 대기 중인 이전 준비는 아직 서버에 남아 있어도 현재 상태가 아니다.
    if (pending?.action !== 'cancel') {
        if (server?.status === 'ready') return { label: '준비 완료', tone: 'success' };
        if (server?.status === 'pending') return { label: '준비 중', tone: 'progress' };
        if (server?.status === 'failed') return { label: '준비 실패', tone: 'danger' };
        if (server === undefined) return { label: '상태 확인 중', tone: 'muted' };
    }
    const timing = prepareTimingOf(alarm);
    if (timing === 'none') {
        return { label: '자동 준비 안 함', detail: '알람이 울릴 때 준비해요', tone: 'muted' };
    }
    return {
        label: '준비 예정',
        detail:
            timing === 'before_alarm' ? `알람 ${prepareHoursOf(alarm)}시간 전` : '문제 풀이 직후',
        tone: 'muted',
    };
}

export function useAlarmPreparation(alarm: Alarm) {
    const pending = useAlarmStore(
        (state) => state.pendingQuestionSyncByUser[alarm.userId]?.[alarm.id],
    );
    const held = useAlarmStore((state) => state.heldPreparationByUser?.[alarm.userId]?.[alarm.id]);
    const query = useQuery({
        queryKey: preparationKeys.detail(alarm.userId, alarm.id),
        queryFn: () => getQuestionPreparation(alarm.id),
        enabled: alarm.isEnabled,
        refetchInterval: (current) =>
            (pending && pending.action !== 'cancel') || current.state.data?.status === 'pending'
                ? 3000
                : false,
        ...freshQuery,
    });
    // 조회에 실패하면 상태를 단정하지 않고 기기 설정만으로 보여 준다.
    const server = query.isError ? null : query.data;
    return {
        badge: describePreparation(alarm, pending, server),
        isReady: pending?.action !== 'cancel' && query.data?.status === 'ready',
        // 끄기 전 같은 설정으로 보류된 문제가 있어 다시 쓸 수 있는지
        canResume: !alarm.isEnabled && held !== undefined && held === settingsKeyOf(alarm),
        refund:
            query.data?.status === 'ready'
                ? { requestPrice: query.data.requestPrice, penalty: query.data.penalty }
                : undefined,
    };
}
