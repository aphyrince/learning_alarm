import { Alert, Text } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import PageHeader from '@/shared/PageHeader';
import PageLayout from '@/shared/PageLayout';
import ConFirmButton from '@/features/user/components/ConFirmButton';
import AlarmForm from '@/features/alarm/components/AlarmForm';
import { useAlarmStore } from '@/features/alarm/hooks/useAlarmStore';
import type { AlarmInput } from '@/features/alarm/hooks/useAlarmStore';

export default function ModifyAlarmScreen() {
    const { id, userId } = useLocalSearchParams<{ id: string; userId: string }>();
    const alarm = useAlarmStore((state) =>
        state.alarmsByUser[userId]?.find((item) => item.id === id),
    );

    if (!alarm) {
        return (
            <PageLayout>
                <PageHeader text='알람' />
                <Text className='text-foreground-secondary'>알람을 찾을 수 없습니다.</Text>
            </PageLayout>
        );
    }

    const handleSubmit = (input: AlarmInput) => {
        useAlarmStore.getState().updateAlarm(alarm.userId, alarm.id, input);
        router.back();
    };

    const confirmRemove = () =>
        Alert.alert('알람 삭제', '이 알람을 삭제하시겠습니까?', [
            { text: '취소', style: 'cancel' },
            {
                text: '삭제',
                style: 'destructive',
                onPress: () => {
                    useAlarmStore.getState().removeAlarm(alarm.userId, alarm.id);
                    router.back();
                },
            },
        ]);

    const { id: _id, userId: _userId, ...initial } = alarm;

    return (
        <PageLayout>
            <PageHeader text='알람 수정' />
            <AlarmForm initial={initial} onSubmit={handleSubmit}>
                <ConFirmButton variant='danger' size='md' text='알람 삭제' onPress={confirmRemove} />
            </AlarmForm>
        </PageLayout>
    );
}
