import { Alert } from 'react-native';
import { router } from 'expo-router';
import PageLayout from '@/shared/PageLayout';
import AlarmForm from '@/features/alarm/components/AlarmForm';
import { useAlarms } from '@/features/alarm/hooks/useAlarms';
import { ensureNotificationPermission } from '@/features/alarm/notifications/scheduler';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import type { AlarmInput } from '@/features/alarm/hooks/useAlarmStore';

export default function CreateAlarmScreen() {
    const { t } = useTranslation();
    const { add, isReady } = useAlarms();

    const handleSubmit = async (input: AlarmInput) => {
        if (!isReady) {
            Alert.alert(t('alarm.loginRequired'), t('alarm.loginRequiredBody'));
            return;
        }
        add(input);
        // 권한이 없어도 알람은 저장하되, 울리지 않는 이유를 알려 준다.
        if (!(await ensureNotificationPermission())) {
            Alert.alert(t('sync.notification'), t('sync.notificationBody'));
        }
        router.back();
    };

    return (
        <PageLayout title={t('alarm.create')}>
            <AlarmForm onSubmit={handleSubmit} />
        </PageLayout>
    );
}
