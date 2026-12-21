import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useUser } from '@/features/user/hooks/useUser';
import { useSettingStore } from '@/features/settings/hooks/useSettingStore';
import { ensureInfoChannel } from '@/features/alarm/notifications/preparationReady';
import { syncPushRegistration } from './pushToken';

// 로그인한 사용자의 기기를 푸시 대상으로 등록하거나 해제한다. 앱 최상단에서 한 번만 사용한다.
// 알림 권한은 나중에 허용될 수 있어 앱으로 돌아올 때마다 다시 확인한다.
export function usePushRegistration() {
    const { data: user } = useUser();
    const userId = user?.id;
    const enabled = useSettingStore((state) => state.notificationsEnabled);
    const language = useSettingStore((state) => state.language);
    const [resume, setResume] = useState(0);

    useEffect(() => {
        const subscription = AppState.addEventListener('change', (state) => {
            if (state === 'active') setResume((value) => value + 1);
        });
        return () => subscription.remove();
    }, []);

    useEffect(() => {
        if (!userId) return;
        void (async () => {
            // 푸시는 준비 완료 알림 채널로 온다. 채널이 없으면 Android에서 보이지 않는다.
            await ensureInfoChannel();
            await syncPushRegistration(userId, enabled, language);
        })().catch((error: unknown) => console.warn('[push] registration failed', error));
    }, [userId, enabled, language, resume]);
}
