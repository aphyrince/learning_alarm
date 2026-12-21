import type { PropsWithChildren, ReactNode } from 'react';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

type Props = PropsWithChildren<{
    // 네이티브 헤더에 표시할 제목. 없으면 헤더가 없는 탭 화면으로 보고 상단 여백을 준다.
    title?: string | ReactNode;
}>;

export default function PageLayout({ title, children }: Props) {
    return (
        <SafeAreaView className='flex-1 bg-background'>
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
