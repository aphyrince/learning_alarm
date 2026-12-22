import { Alert } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import PageLayout from '@/shared/PageLayout';
import Text from '@/shared/Text';
import ConFirmButton from '@/features/user/components/ConFirmButton';
import AlarmForm from '@/features/alarm/components/AlarmForm';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import { useAlarmStore } from '@/features/alarm/hooks/useAlarmStore';
import type { AlarmInput } from '@/features/alarm/hooks/useAlarmStore';

export default function ModifyAlarmScreen() {
    const { t } = useTranslation();
    const { id, userId } = useLocalSearchParams<{ id: string; userId: string }>();
    const alarm = useAlarmStore((state) =>
        state.alarmsByUser[userId]?.find((item) => item.id === id),
    );

    if (!alarm) {
        return (
            <PageLayout title={t('alarm.edit')}>
                <Text className='text-foreground-secondary'>{t('alarm.notFound')}</Text>
            </PageLayout>
        );
    }

    const handleSubmit = (input: AlarmInput) => {
        useAlarmStore.getState().updateAlarm(alarm.userId, alarm.id, input);
        router.back();
    };

    const confirmRemove = () =>
        Alert.alert(t('alarm.delete'), t('alarm.deleteConfirm'), [
            { text: t('common.cancel'), style: 'cancel' },
            {
                text: t('common.delete'),
                style: 'destructive',
                onPress: () => {
                    useAlarmStore.getState().removeAlarm(alarm.userId, alarm.id);
                    router.back();
                },
            },
        ]);

    const { id: _id, userId: _userId, ...initial } = alarm;

    return (
        <PageLayout title={<></>}>
            <AlarmForm initial={initial} onSubmit={handleSubmit}>
                <ConFirmButton
                    variant='danger'
                    size='md'
                    text={t('alarm.delete')}
                    onPress={confirmRemove}
                />
            </AlarmForm>
        </PageLayout>
    );
}
