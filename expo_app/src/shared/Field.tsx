import type { PropsWithChildren } from 'react';
import { Text, View } from 'react-native';

export default function Field({ label, children }: PropsWithChildren<{ label: string }>) {
    return (
        <View className='gap-2'>
            <Text className='text-foreground-secondary'>{label}</Text>
            {children}
        </View>
    );
}
