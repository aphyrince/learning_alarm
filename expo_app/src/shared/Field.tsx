import type { PropsWithChildren } from 'react';
import { View } from 'react-native';
import Text from '@/shared/Text';

export default function Field({ label, children }: PropsWithChildren<{ label: string }>) {
    return (
        <View className='gap-2'>
            <Text className='text-foreground-secondary'>{label}</Text>
            {children}
        </View>
    );
}
