import { Alert, Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import ThemedSwitch from '@/shared/ThemedSwitch';
import cn from '@/lib/utils/cn';
import type Alarm from '../types/Alarm';
import { dayLabels, displayDayOrder, formatRepeat, formatTime } from '../utils/time';
import { useCallback, useMemo } from 'react';
import HorizonLine from '@/shared/HorizonLine';

interface Props {
    alarm: Alarm;
    onToggle: (id: string) => void;
    onRemove: (id: string) => void;
}

export default function AlarmCard({ alarm, onToggle, onRemove }: Props) {
    const { period, text } = useMemo(() => formatTime(alarm.time), [alarm.time]);

    const confirmRemove = useCallback(
        () =>
            Alert.alert('알람 삭제', '이 알람을 삭제하시겠습니까?', [
                { text: '취소', style: 'cancel' },
                { text: '삭제', style: 'destructive', onPress: () => onRemove(alarm.id) },
            ]),
        [alarm.id],
    );

    return (
        <TouchableOpacity
            className={cn('bg-surface p-4 gap-4 rounded-2xl', !alarm.isEnabled && 'opacity-60')}
            onPress={() => router.push({ pathname: '/alarm/[id]', params: { id: alarm.id } })}
            onLongPress={confirmRemove}
        >
            <View className='flex flex-row items-center'>
                <View className='flex-1 gap-2'>
                    <Text className='text-foreground'>{alarm.memo || '알람'}</Text>
                    <View className='flex flex-row items-end gap-2'>
                        <Text className='text-foreground pb-1'>{period}</Text>
                        <Text className='text-foreground text-4xl font-bold'>{text}</Text>
                    </View>
                </View>
                <View className='gap-4'>
                    <View className='ml-auto'>
                        <ThemedSwitch
                            value={alarm.isEnabled}
                            onValueChange={() => onToggle(alarm.id)}
                        />
                    </View>
                    {alarm.repeatDays.length === 0 || alarm.repeatDays.length === 7 ? (
                        <Text className='text-foreground-secondary'>
                            {formatRepeat(alarm.repeatDays)}
                        </Text>
                    ) : (
                        <View className='flex flex-row gap-3'>
                            {displayDayOrder.map((day) => (
                                <Text
                                    key={day}
                                    className={cn(
                                        alarm.repeatDays.includes(day)
                                            ? 'text-foreground'
                                            : 'text-foreground-secondary',
                                    )}
                                >
                                    {dayLabels[day]}
                                </Text>
                            ))}
                        </View>
                    )}
                </View>
            </View>

            <HorizonLine />

            <View className='flex flex-row'>
                <Text className='flex-1 text-foreground-secondary'>학습 주제 :</Text>
                <Text className='text-foreground'>
                    {alarm.studyPrompt} · {alarm.difficulty}
                </Text>
            </View>
        </TouchableOpacity>
    );
}
