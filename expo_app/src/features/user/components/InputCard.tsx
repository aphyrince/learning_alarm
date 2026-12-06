import cn from '@/lib/utils/cn';
import { View, Text, TextInput, type KeyboardTypeOptions } from 'react-native';

interface Props {
    label: string;
    value: string;
    onChangeText: (text: string) => void;
    placeholder?: string;
    secure?: true;
    keyboardType?: KeyboardTypeOptions;
    maxLength?: number;
}

export default function InputCard({
    label,
    value,
    onChangeText,
    placeholder,
    secure,
    keyboardType,
    maxLength,
}: Props) {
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
                value={value}
                onChangeText={onChangeText}
                placeholder={placeholder}
                textAlignVertical='center'
                secureTextEntry={secure}
                keyboardType={keyboardType}
                maxLength={maxLength}
            />
        </View>
    );
}
