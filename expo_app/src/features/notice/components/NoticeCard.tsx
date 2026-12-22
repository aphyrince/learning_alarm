import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { ChevronDown, Pin } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import Animated, { LinearTransition, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import cn from '@/lib/utils/cn';
import type Notice from '../types/Notice';
import Text from '@/shared/Text';

interface Props {
    notice: Notice;
}

// 접힌 상태에서는 내용을 두 줄만 보여 주고, 누르면 전체를 펼치는 공지 카드.
export default function NoticeCard({ notice }: Props) {
    const { t, locale } = useTranslation();
    const [open, setOpen] = useState(false);
    const primary = useUnstableNativeVariable('--color-primary');
    const secondary = useUnstableNativeVariable('--color-foreground-secondary');
    const onPrimary = useUnstableNativeVariable('--color-primary-foreground');
    const chevronStyle = useAnimatedStyle(() => ({
        transform: [{ rotate: withTiming(open ? '180deg' : '0deg') }],
    }));

    return (
        <Animated.View layout={LinearTransition}>
            <Pressable
                className={cn(
                    'bg-surface p-4 gap-2 rounded-2xl overflow-hidden border',
                    notice.isPinned ? 'border-primary' : 'border-surface',
                )}
                accessibilityRole='button'
                accessibilityState={{ expanded: open }}
                onPress={() => setOpen((value) => !value)}
            >
                <View className='flex flex-row items-center gap-2'>
                    {notice.isPinned && (
                        <View className='flex flex-row items-center gap-1 rounded-full bg-primary px-2 py-0.5'>
                            <Pin size={12} color={onPrimary} />
                            <Text className='text-primary-foreground text-xs font-bold'>
                                {t('notice.pinned')}
                            </Text>
                        </View>
                    )}
                    <Text className='text-foreground-secondary text-sm'>
                        {notice.createdAt.toLocaleDateString(locale)}
                    </Text>
                    <Animated.View className='ml-auto' style={chevronStyle}>
                        <ChevronDown size={20} color={open ? primary : secondary} />
                    </Animated.View>
                </View>
                <Text className='text-foreground text-lg font-semibold'>{notice.title}</Text>
                <Text
                    className={cn('leading-6', open ? 'text-foreground' : 'text-foreground-secondary')}
                    numberOfLines={open ? undefined : 2}
                >
                    {notice.content}
                </Text>
            </Pressable>
        </Animated.View>
    );
}
