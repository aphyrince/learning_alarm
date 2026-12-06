import { Alert, Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import ThemedSwitch from '@/shared/ThemedSwitch';
import cn from '@/lib/utils/cn';
import type Alarm from '../types/Alarm';
import { dayLabels, displayDayOrder, formatRepeat, formatTime } from '../utils/time';
import { useCallback, useMemo } from 'react';
import HorizonLine from '@/shared/HorizonLine';
import { useAlarmPreparation } from '../hooks/useAlarmPreparation';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';

interface Props {
    alarm: Alarm;
    onToggle: (id: string, options?: { resumeHeld?: boolean }) => void;
    onRemove: (id: string) => void;
    // 순서 편집 중에는 스위치 대신 위·아래 이동 버튼을 보여 준다.
    reorder?: { canMoveUp: boolean; canMoveDown: boolean; onMove: (offset: -1 | 1) => void };
}

export default function AlarmCard({ alarm, onToggle, onRemove, reorder }: Props) {
    const { period, text } = useMemo(() => formatTime(alarm.time), [alarm.time]);
    const { badge, isReady, canResume, refund } = useAlarmPreparation(alarm);
    const iconColor = useUnstableNativeVariable('--color-foreground');

    const confirmRemove = useCallback(
        () =>
            Alert.alert('알람 삭제', '이 알람을 삭제하시겠습니까?', [
                { text: '취소', style: 'cancel' },
                { text: '삭제', style: 'destructive', onPress: () => onRemove(alarm.id) },
            ]),
        [alarm.id],
    );

    const handleToggle = () => {
        // 설정을 바꾸지 않고 다시 켜면 끄기 전에 준비해 둔 문제를 쓸지 묻는다.
        if (canResume) {
            Alert.alert(
                '이전에 준비된 문제가 있어요',
                [
                    '알람을 끄기 전에 준비해 둔 문제를 다시 사용할까요?',
                    '• 문제 준비 비용은 다시 차감되지 않아요.',
                    '• 오답·패스 페널티 코인은 다시 예약(차감)되고, 정답을 맞히면 돌려받아요.',
                ].join('\n'),
                [
                    { text: '취소', style: 'cancel' },
                    { text: '새 문제 준비', onPress: () => onToggle(alarm.id) },
                    { text: '이전 문제 사용', onPress: () => onToggle(alarm.id, { resumeHeld: true }) },
                ],
            );
            return;
        }
        // 준비된 문제가 있는 알람을 끄면 문제 준비에 쓴 코인은 돌려받지 못하므로 먼저 확인한다.
        if (!alarm.isEnabled || !isReady) {
            onToggle(alarm.id);
            return;
        }
        const penalty = refund?.penalty;
        const price = refund?.requestPrice;
        Alert.alert(
            '준비된 문제가 있어요',
            [
                `• 오답·패스 페널티 코인${penalty === undefined ? '' : ` ${penalty}개`}만 환불돼요.`,
                `• 문제 준비에 쓴 코인${price === undefined ? '' : ` ${price}개`}은 환불되지 않아요.`,
                '알람 설정을 바꾸지 않고 다시 켜면 준비된 문제를 다시 사용할 수 있어요.',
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
            disabled={reorder !== undefined}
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
                        {reorder ? (
                            <View className='flex flex-row gap-2'>
                                <TouchableOpacity
                                    className={cn('p-2 rounded-full bg-background', !reorder.canMoveUp && 'opacity-30')}
                                    disabled={!reorder.canMoveUp}
                                    accessibilityLabel='위로 이동'
                                    onPress={() => reorder.onMove(-1)}
                                >
                                    <ChevronUp size={24} color={iconColor} />
                                </TouchableOpacity>
                                <TouchableOpacity
                                    className={cn('p-2 rounded-full bg-background', !reorder.canMoveDown && 'opacity-30')}
                                    disabled={!reorder.canMoveDown}
                                    accessibilityLabel='아래로 이동'
                                    onPress={() => reorder.onMove(1)}
                                >
                                    <ChevronDown size={24} color={iconColor} />
                                </TouchableOpacity>
                            </View>
                        ) : (
                            <ThemedSwitch
                                value={alarm.isEnabled}
                                onValueChange={handleToggle}
                            />
                        )}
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
                    {alarm.studyPrompt} · {alarm.difficulty === '커스텀' && alarm.customDifficulty
                        ? `커스텀(${alarm.customDifficulty})`
                        : alarm.difficulty}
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
