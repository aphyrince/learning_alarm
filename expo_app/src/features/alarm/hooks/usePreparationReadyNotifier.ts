import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { preparationKeys, type QuestionPreparation } from '@/features/question/api/recommendations';
import { handlePreparationStatus } from '../notifications/preparationReady';
import { rememberPreparation } from '../utils/rememberPreparation';
import { useAlarmStore } from './useAlarmStore';

// 문제 준비 상태 조회 결과를 지켜보다가 준비가 끝나면 문제를 기기에 저장하고 알린다.
// 앱 최상단에서 한 번만 사용한다.
export function usePreparationReadyNotifier() {
    const queryClient = useQueryClient();

    useEffect(
        () =>
            queryClient.getQueryCache().subscribe((event) => {
                if (event.type !== 'updated' || event.action.type !== 'success') return;
                const [root, userId, alarmId] = event.query.queryKey as unknown[];
                if (root !== preparationKeys.all[0]) return;
                if (typeof userId !== 'string' || typeof alarmId !== 'string') return;
                const alarm = useAlarmStore
                    .getState()
                    .alarmsByUser[userId]?.find((item) => item.id === alarmId);
                const preparation = event.query.state.data as QuestionPreparation | null;
                if (alarm) {
                    void rememberPreparation(userId, alarm, preparation).catch(console.error);
                }
                handlePreparationStatus(userId, alarm, preparation);
            }),
        [queryClient],
    );
}
