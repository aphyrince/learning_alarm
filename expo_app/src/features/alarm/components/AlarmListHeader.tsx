import { View, Text, TouchableOpacity } from 'react-native';
import { useAlarms } from '../hooks/useAlarms';
import useAlarmReordering from '../hooks/useAlarmReordering';
import { Check, SlidersHorizontal } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';

export default function AlarmListHeader() {
    const { alarms, sortByTime } = useAlarms();
    const reordering = useAlarmReordering((s) => s.reordering);
    const toggleReordering = useAlarmReordering((s) => s.toggleReordering);
    const iconColor = useUnstableNativeVariable('--color-primary');

    return (
        <>
            {alarms.length > 1 ? (
                <View className='flex flex-row justify-end items-center gap-4'>
                    {reordering && (
                        <TouchableOpacity onPress={sortByTime}>
                            <Text className='text-foreground-secondary'>시간순 정렬</Text>
                        </TouchableOpacity>
                    )}
                    <TouchableOpacity onPress={toggleReordering}>
                        {reordering ? (
                            <Check size={28} color={iconColor} />
                        ) : (
                            <SlidersHorizontal size={28} color={iconColor} />
                        )}
                    </TouchableOpacity>
                </View>
            ) : undefined}
        </>
    );
}
