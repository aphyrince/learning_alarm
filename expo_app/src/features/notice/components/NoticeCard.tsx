import { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { Pin } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import type Notice from '../types/Notice';

interface Props {
    notice: Notice;
}

// 제목을 누르면 내용을 펼치고 접는 공지 카드.
export default function NoticeCard({ notice }: Props) {
    const [open, setOpen] = useState(false);
    const primary = useUnstableNativeVariable('--color-primary');

    return (
        <TouchableOpacity
            className='bg-surface p-4 gap-4 rounded-2xl'
            onPress={() => setOpen((value) => !value)}
        >
            <View className='flex flex-row items-center gap-2'>
                {notice.isPinned && <Pin size={16} color={primary} />}
                <Text className='flex-1 text-foreground text-lg font-semibold'>{notice.title}</Text>
            </View>
            <Text className='text-foreground-secondary'>
                {notice.createdAt.toLocaleDateString('ko-KR')}
            </Text>
            {open && <Text className='text-foreground'>{notice.content}</Text>}
        </TouchableOpacity>
    );
}
