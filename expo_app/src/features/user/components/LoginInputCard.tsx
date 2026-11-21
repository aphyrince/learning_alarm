import cn from '@/lib/utils/cn';
import { View, Text, TextInput } from 'react-native';

interface Props {
    label: string;
    name: string;
    onChangeText: (text: string) => void;
    placeholder?: string;
}

export default function LoginInputCard({ label, name, onChangeText, placeholder }: Props) {
    return (
        <View className='gap-4'>
            <Text className={cn('text-primary text-3xl font-light')}>{label}</Text>
            <TextInput
                className={cn(
                    'w-full',
                    'text-[2rem] py-2 text-foreground',
                    'placeholder:text-foreground-secondary',
                    'border-b border-border',
                    'focus:border-primary',
                )}
                value={name}
                onChangeText={onChangeText}
                placeholder={placeholder}
                textAlignVertical='center'
            />
        </View>
    );
}
