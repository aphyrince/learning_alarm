import { View } from 'react-native';
import { PropsWithChildren } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import cn from '@/lib/utils/cn';

type Props = { pb?: true } & PropsWithChildren;

export default function PageLayout({ children, pb }: Props) {
    return (
        <SafeAreaView className='bg-background' edges={['top']}>
            <View
                className={cn(
                    'w-full h-full bg-background p-4 pb-0 gap-4 overflow-auto',
                    pb && 'pb-16',
                )}
            >
                {children}
            </View>
        </SafeAreaView>
    );
}
