import { Alert, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import ThemedSwitch from '@/shared/ThemedSwitch';
import cn from '@/lib/utils/cn';
import type Alarm from '../types/Alarm';
import { displayDayOrder, formatTime } from '../utils/time';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import { CUSTOM_DIFFICULTY, difficultyLabel } from '@/features/question/utils/difficulty';
import HorizonLine from '@/shared/HorizonLine';
import { useAlarmPreparation } from '../hooks/useAlarmPreparation';
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import AlarmPreparationBadge from './AlarmPreparationBadge';
import Text from '@/shared/Text';

interface Props {
    alarm: Alarm;
    onToggle: (id: string, options?: { resumeHeld?: boolean }) => void;
    onRemove: (id: string) => void;
    // 순서 편집 중에는 스위치 대신 위·아래 이동 버튼을 보여 준다.
    reorder?: { canMoveUp: boolean; canMoveDown: boolean; onMove: (offset: -1 | 1) => void };
}

export default function AlarmCard({ alarm, onToggle, onRemove, reorder }: Props) {
    const { t } = useTranslation();
    const { period, text } = formatTime(alarm.time, t);
    const { badge, isReady, canResume, refund, canRetry, retry } = useAlarmPreparation(alarm);
    const iconColor = useUnstableNativeVariable('--color-primary');
    const dangerColor = useUnstableNativeVariable('--color-danger');

    const confirmRemove = () =>
        Alert.alert(t('alarm.delete'), t('alarm.deleteConfirm'), [
            { text: t('common.cancel'), style: 'cancel' },
            { text: t('common.delete'), style: 'destructive', onPress: () => onRemove(alarm.id) },
        ]);

    const handleToggle = () => {
        // 설정을 바꾸지 않고 다시 켜면 끄기 전에 준비해 둔 문제를 쓸지 묻는다.
        if (canResume) {
            Alert.alert(t('alarm.resumeTitle'), t('alarm.resumeBody'), [
                { text: t('common.cancel'), style: 'cancel' },
                { text: t('alarm.resumeNew'), onPress: () => onToggle(alarm.id) },
                {
                    text: t('alarm.resumeHeld'),
                    onPress: () => onToggle(alarm.id, { resumeHeld: true }),
                },
            ]);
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
            t('alarm.preparedTitle'),
            [
                penalty === undefined
                    ? t('alarm.preparedPenalty')
                    : t('alarm.preparedPenaltyCoins', { coins: penalty }),
                price === undefined
                    ? t('alarm.preparedPrice')
                    : t('alarm.preparedPriceCoins', { coins: price }),
                t('alarm.preparedHint'),
            ].join('\n'),
            [
                { text: t('common.cancel'), style: 'cancel' },
                {
                    text: t('alarm.turnOff'),
                    style: 'destructive',
                    onPress: () => onToggle(alarm.id),
                },
            ],
        );
    };

    return (
        <TouchableOpacity
            className={cn('bg-surface p-4 gap-4 rounded-2xl', !alarm.isEnabled && 'opacity-60')}
            disabled={reorder !== undefined}
            onPress={() =>
                router.push({
                    pathname: '/alarm/[id]',
                    params: { id: alarm.id, userId: alarm.userId },
                })
            }
            onLongPress={confirmRemove}
        >
            <View className='flex flex-row items-center'>
                <View className='flex-1 gap-2'>
                    <Text className='text-foreground'>{alarm.memo || t('alarm.defaultName')}</Text>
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
                                    className={cn(
                                        'px-2 rounded-full bg-background',
                                        !reorder.canMoveUp && 'opacity-30',
                                    )}
                                    disabled={!reorder.canMoveUp}
                                    accessibilityLabel={t('alarm.moveUp')}
                                    onPress={() => reorder.onMove(-1)}
                                >
                                    <ChevronUp size={28} color={iconColor} />
                                </TouchableOpacity>
                                <TouchableOpacity
                                    className={cn(
                                        'px-2 rounded-full bg-background',
                                        !reorder.canMoveDown && 'opacity-30',
                                    )}
                                    disabled={!reorder.canMoveDown}
                                    accessibilityLabel={t('alarm.moveDown')}
                                    onPress={() => reorder.onMove(1)}
                                >
                                    <ChevronDown size={28} color={iconColor} />
                                </TouchableOpacity>
                            </View>
                        ) : (
                            <View className='flex flex-row items-center gap-4'>
                                <AlarmPreparationBadge badge={badge} />
                                <ThemedSwitch
                                    value={alarm.isEnabled}
                                    onValueChange={handleToggle}
                                />
                            </View>
                        )}
                    </View>
                    {alarm.repeatDays.length === 0 || alarm.repeatDays.length === 7 ? (
                        <Text className='text-foreground-secondary'>
                            {t(alarm.repeatDays.length === 0 ? 'time.once' : 'time.everyday')}
                        </Text>
                    ) : (
                        <View className='flex flex-row gap-3'>
                            {displayDayOrder.map((day) => (
                                <Text
                                    key={day}
                                    className={cn(
                                        alarm.repeatDays.includes(day)
                                            ? 'text-foreground'
                                            : 'text-foreground-secondary opacity-50',
                                    )}
                                >
                                    {t(`day.${day}`)}
                                </Text>
                            ))}
                        </View>
                    )}
                </View>
            </View>

            <HorizonLine />

            <View className='flex flex-row'>
                <Text className='flex-1 text-foreground-secondary'>{t('alarm.topic')}</Text>
                <Text className='text-foreground'>
                    {alarm.studyPrompt} · {difficultyLabel(alarm.difficulty, t)}
                    {alarm.difficulty === CUSTOM_DIFFICULTY && alarm.customDifficulty
                        ? `(${alarm.customDifficulty})`
                        : ''}
                </Text>
            </View>

            {canRetry && reorder === undefined && (
                <TouchableOpacity
                    className='flex flex-row items-center justify-center gap-2 rounded-full border border-danger py-2'
                    accessibilityLabel={t('alarm.retryPreparation')}
                    onPress={retry}
                >
                    <RotateCcw size={16} color={dangerColor} />
                    <Text className='text-danger font-semibold'>{t('alarm.retryPreparation')}</Text>
                </TouchableOpacity>
            )}
        </TouchableOpacity>
    );
}
