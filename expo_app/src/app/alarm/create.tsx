import { Alert } from 'react-native';
import { router } from 'expo-router';
import PageHeader from '@/shared/PageHeader';
import PageLayout from '@/shared/PageLayout';
import AlarmForm from '@/features/alarm/components/AlarmForm';
import { useAlarms } from '@/features/alarm/hooks/useAlarms';
import { ensureNotificationPermission } from '@/features/alarm/notifications/scheduler';
import type { AlarmInput } from '@/features/alarm/hooks/useAlarmStore';

export default function CreateAlarmScreen() {
    const { add, isReady } = useAlarms();

    const handleSubmit = async (input: AlarmInput) => {
        if (!isReady) {
            Alert.alert('로그인이 필요합니다', '로그인 후 알람을 추가할 수 있습니다.');
            return;
        }
        add(input);
        // 권한이 없어도 알람은 저장하되, 울리지 않는 이유를 알려 준다.
        if (!(await ensureNotificationPermission())) {
            Alert.alert('알림 권한 필요', '설정에서 알림을 허용해야 알람이 울립니다.');
        }
        router.back();
    };

    return (
        <PageLayout>
            <PageHeader text='알람 추가' />
            <AlarmForm onSubmit={handleSubmit} />
        </PageLayout>
    );
}
