import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ChevronDown, Pin } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import Animated, { LinearTransition, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import Reveal from '@/shared/Reveal';
import type Notice from '../types/Notice';

interface Props {
    notice: Notice;
}

// 제목을 누르면 내용을 펼치고 접는 공지 카드.
export default function NoticeCard({ notice }: Props) {
    const { locale } = useTranslation();
    const [open, setOpen] = useState(false);
    const primary = useUnstableNativeVariable('--color-primary');
    const secondary = useUnstableNativeVariable('--color-foreground-secondary');
    const chevronStyle = useAnimatedStyle(() => ({
        transform: [{ rotate: withTiming(open ? '180deg' : '0deg') }],
    }));

    return (
        <Animated.View layout={LinearTransition}>
            <Pressable
                className='bg-surface p-4 gap-4 rounded-2xl overflow-hidden'
                accessibilityRole='button'
                accessibilityState={{ expanded: open }}
                onPress={() => setOpen((value) => !value)}
            >
                <View className='flex flex-row items-center gap-2'>
                    {notice.isPinned && <Pin size={16} color={primary} />}
                    <Text className='flex-1 text-foreground text-lg font-semibold'>
                        {notice.title}
                    </Text>
                    <Animated.View style={chevronStyle}>
                        <ChevronDown size={20} color={secondary} />
                    </Animated.View>
                </View>
                <Text className='text-foreground-secondary'>
                    {notice.createdAt.toLocaleDateString(locale)}
                </Text>
                <Reveal visible={open}>
                    <Text className='text-foreground'>{notice.content}</Text>
                </Reveal>
            </Pressable>
        </Animated.View>
    );
}
