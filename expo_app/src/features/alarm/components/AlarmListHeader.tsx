import { View, Text, TouchableOpacity } from 'react-native';
import { useAlarms } from '../hooks/useAlarms';
import useAlarmReordering from '../hooks/useAlarmReordering';
import { Check, SlidersHorizontal } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import cn from '@/lib/utils/cn';

export default function AlarmListHeader() {
    const { alarms, sortByTime } = useAlarms();
    const reordering = useAlarmReordering((s) => s.reordering);
    const toggleReordering = useAlarmReordering((s) => s.toggleReordering);
    const primary = useUnstableNativeVariable('--color-primary');
    const foreground = useUnstableNativeVariable('--color-foreground');
    const foreground_primary = useUnstableNativeVariable('--color-foreground-primary');

    return (
        <View className='min-h-12 flex flex-row justify-end items-center'>
            {alarms.length > 1 ? (
                <View className='flex flex-row justify-end items-center gap-4'>
                    {reordering && (
                        <TouchableOpacity
                            onPress={sortByTime}
                            className='py-[0.4rem] px-4 rounded-full bg-primary'
                        >
                            <Text className='text-lg text-primary-foreground font-bold'>
                                시간순 정렬
                            </Text>
                        </TouchableOpacity>
                    )}
                    <TouchableOpacity
                        onPress={toggleReordering}
                        className={cn(reordering && 'py-2 px-4 rounded-full bg-primary')}
                    >
                        {reordering ? (
                            <Check size={20} color={foreground_primary} />
                        ) : (
                            <SlidersHorizontal size={28} color={foreground} />
                        )}
                    </TouchableOpacity>
                </View>
            ) : undefined}
        </View>
    );
}
