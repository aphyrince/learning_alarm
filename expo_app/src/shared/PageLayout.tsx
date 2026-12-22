import type { PropsWithChildren, ReactNode } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Text from '@/shared/Text';

type Props = PropsWithChildren<{
    // 화면 상단에 표시할 제목. 없으면 탭 화면으로 본다.
    title?: string | ReactNode;
}>;

// 탭 화면은 탭 바가 콘텐츠 위에 겹쳐 뜨므로 하단 안전 영역을 비우지 않는다.
const tabEdges = ['top', 'left', 'right'] as const;

export default function PageLayout({ title, children }: Props) {
    return (
        <SafeAreaView
            className='flex-1 bg-background'
            edges={title === undefined ? tabEdges : undefined}
        >
            {title && (
                <View className='w-full justify-center  h-12'>
                    <Text className='text-foreground text-center text-2xl font-semibold'>
                        {title}
                    </Text>
                </View>
            )}

            <View className='flex-1 p-4 pb-0 gap-4'>{children}</View>
        </SafeAreaView>
    );
}
