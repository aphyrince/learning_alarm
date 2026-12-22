import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { ArrowDownLeft, ArrowUpRight, Mail, Megaphone } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import { formatDateTime } from '@/features/question/utils/attempts';
import Reveal from '@/shared/Reveal';
import Text from '@/shared/Text';
import cn from '@/lib/utils/cn';
import type { InboxItem } from '../hooks/useInbox';

interface Props {
    item: InboxItem;
    unread: boolean;
}

const labelKeys = {
    coin_spent: 'inbox.coinSpent',
    coin_received: 'inbox.coinReceived',
    notice: 'inbox.notice',
    message: 'inbox.message',
} as const;

// 알림함의 한 줄. 공지와 메시지는 눌러서 내용을 펼친다.
export default function InboxItemCard({ item, unread }: Props) {
    const { t, locale } = useTranslation();
    const [open, setOpen] = useState(false);
    const primary = useUnstableNativeVariable('--color-primary');
    const danger = useUnstableNativeVariable('--color-danger');
    const success = useUnstableNativeVariable('--color-success');
    const expandable = item.body !== '';

    const Icon = {
        coin_spent: ArrowUpRight,
        coin_received: ArrowDownLeft,
        notice: Megaphone,
        message: Mail,
    }[item.kind];
    const iconColor =
        item.kind === 'coin_spent' ? danger : item.kind === 'coin_received' ? success : primary;

    return (
        <Pressable
            className='flex flex-row gap-3 p-4 rounded-2xl bg-surface'
            disabled={!expandable}
            accessibilityRole={expandable ? 'button' : undefined}
            accessibilityState={expandable ? { expanded: open } : undefined}
            onPress={() => setOpen((value) => !value)}
        >
            <View className='size-10 rounded-full bg-background items-center justify-center'>
                <Icon size={20} color={iconColor} />
            </View>
            <View className='flex-1 gap-1'>
                <View className='flex flex-row items-center gap-2'>
                    <Text className='text-foreground-secondary text-sm'>
                        {t(labelKeys[item.kind])}
                    </Text>
                    {unread && <View className='size-2 rounded-full bg-danger' />}
                    <Text className='ml-auto text-foreground-secondary text-xs'>
                        {formatDateTime(item.createdAt, locale)}
                    </Text>
                </View>
                <View className='flex flex-row items-center gap-2'>
                    <Text
                        className={cn('flex-1 text-foreground text-lg', unread && 'font-semibold')}
                        numberOfLines={open ? undefined : 1}
                    >
                        {item.title}
                    </Text>
                    {item.amount !== undefined && (
                        <Text
                            className={cn(
                                'text-lg font-bold',
                                item.amount < 0 ? 'text-danger' : 'text-success',
                            )}
                        >
                            {item.amount > 0 ? '+' : ''}
                            {item.amount}
                        </Text>
                    )}
                </View>
                {expandable && (
                    <Reveal visible={open}>
                        <Text className='text-foreground pt-1'>{item.body}</Text>
                    </Reveal>
                )}
            </View>
        </Pressable>
    );
}
