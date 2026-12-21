import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { cachedQuery, freshness } from '@/lib/storage/freshQuery';
import {
    getQuestionPreparation,
    preparationKeys,
    type QuestionPreparation,
} from '@/features/question/api/recommendations';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import type { Translate } from '@/lib/i18n';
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
    t: Translate,
): PreparationBadge | null {
    if (!alarm.isEnabled) return null;
    if (pending && pending.action !== 'cancel') {
        if (pending.failure === 'balance') {
            return { label: t('badge.failed'), detail: t('badge.noCoins'), tone: 'danger' };
        }
        if (pending.failure)
            return { label: t('badge.failed'), detail: t('badge.willRetry'), tone: 'danger' };
        return { label: t('badge.preparing'), tone: 'progress' };
    }
    // 정리하려고 대기 중인 이전 준비는 아직 서버에 남아 있어도 현재 상태가 아니다.
    if (pending?.action !== 'cancel') {
        if (server?.status === 'ready') return { label: t('badge.ready'), tone: 'success' };
        if (server?.status === 'pending') return { label: t('badge.preparing'), tone: 'progress' };
        if (server?.status === 'failed') return { label: t('badge.failed'), tone: 'danger' };
        if (server === undefined) return { label: t('badge.checking'), tone: 'muted' };
    }
    const timing = prepareTimingOf(alarm);
    if (timing === 'none') {
        return { label: t('badge.manual'), detail: t('badge.whenRinging'), tone: 'muted' };
    }
    return {
        label: t('badge.scheduled'),
        detail:
            timing === 'before_alarm'
                ? t('badge.hoursBefore', { hours: prepareHoursOf(alarm) })
                : t('badge.afterSolve'),
        tone: 'muted',
    };
}

export function useAlarmPreparation(alarm: Alarm) {
    const { t } = useTranslation();
    const queryClient = useQueryClient();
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
        ...cachedQuery(freshness.preparation),
    });
    // 조회에 실패하면 상태를 단정하지 않고 기기 설정만으로 보여 준다.
    const server = query.isError ? null : query.data;
    const badge = describePreparation(alarm, pending, server, t);
    const retry = useCallback(() => {
        useAlarmStore.getState().retryPreparation(alarm.userId, alarm.id);
        void queryClient.invalidateQueries({
            queryKey: preparationKeys.detail(alarm.userId, alarm.id),
        });
    }, [alarm.userId, alarm.id, queryClient]);
    return {
        badge,
        // 문제 준비에 실패했으면 카드에서 바로 다시 시도할 수 있다.
        canRetry: alarm.isEnabled && badge?.tone === 'danger',
        retry,
        isReady: pending?.action !== 'cancel' && query.data?.status === 'ready',
        // 끄기 전 같은 설정으로 보류된 문제가 있어 다시 쓸 수 있는지
        canResume: !alarm.isEnabled && held !== undefined && held === settingsKeyOf(alarm),
        refund:
            query.data?.status === 'ready'
                ? { requestPrice: query.data.requestPrice, penalty: query.data.penalty }
                : undefined,
    };
}
