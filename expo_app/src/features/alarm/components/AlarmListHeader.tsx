import { View, TouchableOpacity } from 'react-native';
import { useAlarms } from '../hooks/useAlarms';
import useAlarmReordering from '../hooks/useAlarmReordering';
import { Check, SlidersHorizontal } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import cn from '@/lib/utils/cn';
import Text from '@/shared/Text';

export default function AlarmListHeader() {
    const { t } = useTranslation();
    const { alarms, sortByTime } = useAlarms();
    const reordering = useAlarmReordering((s) => s.reordering);
    const toggleReordering = useAlarmReordering((s) => s.toggleReordering);
    const foreground = useUnstableNativeVariable('--color-foreground');
    const foreground_primary = useUnstableNativeVariable('--color-primary-foreground');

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
                                {t('alarm.sortByTime')}
                            </Text>
                        </TouchableOpacity>
                    )}
                    <TouchableOpacity
                        onPress={toggleReordering}
                        accessibilityLabel={t('alarm.reorder')}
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
