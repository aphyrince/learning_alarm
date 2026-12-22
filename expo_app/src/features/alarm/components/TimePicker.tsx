import { useState } from 'react';
import { Platform, View } from 'react-native';
import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { useColorScheme, useUnstableNativeVariable } from 'nativewind';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import PressableScale from '@/shared/PressableScale';
import Text from '@/shared/Text';
import { formatTime, parseTime, toTimeString } from '../utils/time';

interface Props {
    value: string; // 07:30
    onChange: (time: string) => void;
}

// 서머타임의 영향을 받지 않도록 날짜는 고정하고 시각만 쓴다.
function toDate(time: string) {
    const { hour, minute } = parseTime(time);
    return new Date(2000, 0, 1, hour, minute);
}

// iOS는 휠을 화면에 바로 보여 주고, Android는 시각을 누르면 Material 시계 대화상자를 연다.
export default function TimePicker({ value, onChange }: Props) {
    const { t, locale } = useTranslation();
    const { colorScheme } = useColorScheme();
    const primary = useUnstableNativeVariable('--color-primary');
    const [open, setOpen] = useState(false);
    const usesDialog = Platform.OS === 'android';
    const { period, text } = formatTime(value, t);

    const handleChange = (date: Date) => {
        setOpen(false);
        onChange(toTimeString({ hour: date.getHours(), minute: date.getMinutes() }));
    };

    return (
        <View>
            {usesDialog && (
                <PressableScale
                    className='flex flex-row items-end justify-center gap-3 rounded-2xl bg-surface p-6'
                    accessibilityLabel={`${t('form.time')} ${period} ${text}`}
                    onPress={() => setOpen(true)}
                >
                    <Text className='pb-2 text-foreground text-xl'>{period}</Text>
                    <Text className='text-foreground text-6xl font-bold'>{text}</Text>
                </PressableScale>
            )}
            {(!usesDialog || open) && (
                <DateTimePicker
                    value={toDate(value)}
                    mode='time'
                    display={usesDialog ? 'default' : 'spinner'}
                    is24Hour={false}
                    locale={locale}
                    themeVariant={colorScheme === 'dark' ? 'dark' : 'light'}
                    accentColor={primary}
                    positiveButton={{ label: t('common.confirm') }}
                    negativeButton={{ label: t('common.cancel') }}
                    onValueChange={(_, date) => handleChange(date)}
                    onDismiss={() => setOpen(false)}
                />
            )}
        </View>
    );
}
