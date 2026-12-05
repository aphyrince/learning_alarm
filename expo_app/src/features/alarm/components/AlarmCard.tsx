import { Alert, Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import ThemedSwitch from '@/shared/ThemedSwitch';
import cn from '@/lib/utils/cn';
import type Alarm from '../types/Alarm';
import { dayLabels, displayDayOrder, formatRepeat, formatTime } from '../utils/time';
import { useCallback, useMemo } from 'react';
import HorizonLine from '@/shared/HorizonLine';
import { useAlarmPreparation } from '../hooks/useAlarmPreparation';

interface Props {
    alarm: Alarm;
    onToggle: (id: string) => void;
    onRemove: (id: string) => void;
}

export default function AlarmCard({ alarm, onToggle, onRemove }: Props) {
    const { period, text } = useMemo(() => formatTime(alarm.time), [alarm.time]);
    const { badge, isReady, refund } = useAlarmPreparation(alarm);

    const confirmRemove = useCallback(
        () =>
            Alert.alert('알람 삭제', '이 알람을 삭제하시겠습니까?', [
                { text: '취소', style: 'cancel' },
                { text: '삭제', style: 'destructive', onPress: () => onRemove(alarm.id) },
            ]),
        [alarm.id],
    );

    // 준비된 문제가 있는 알람을 끄면 문제 준비에 쓴 코인은 돌려받지 못하므로 먼저 확인한다.
    const handleToggle = () => {
        if (!alarm.isEnabled || !isReady) {
            onToggle(alarm.id);
            return;
        }
        const penalty = refund?.penalty;
        const price = refund?.requestPrice;
        Alert.alert(
            '준비된 문제가 있어요',
            [
                '알람을 끄면 이미 준비된 문제는 사용되지 않아요.',
                `• 오답·패스 페널티 코인${penalty === undefined ? '' : ` ${penalty}개`}만 환불돼요.`,
                `• 문제 준비에 쓴 코인${price === undefined ? '' : ` ${price}개`}은 환불되지 않아요.`,
            ].join('\n'),
            [
                { text: '취소', style: 'cancel' },
                { text: '알람 끄기', style: 'destructive', onPress: () => onToggle(alarm.id) },
            ],
        );
    };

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
                            onValueChange={handleToggle}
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
            {badge && (
                <View className='flex flex-row'>
                    <Text className='flex-1 text-foreground-secondary'>문제 준비 :</Text>
                    <Text
                        className={cn(
                            'font-bold',
                            badge.tone === 'success' && 'text-success',
                            badge.tone === 'danger' && 'text-danger',
                            badge.tone === 'progress' && 'text-primary',
                            badge.tone === 'muted' && 'text-foreground-secondary',
                        )}
                    >
                        {badge.label}
                        {badge.detail && (
                            <Text className='font-normal text-foreground-secondary'> · {badge.detail}</Text>
                        )}
                    </Text>
                </View>
            )}
        </TouchableOpacity>
    );
}
