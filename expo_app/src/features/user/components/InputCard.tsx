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
        <View className='gap-2'>
            <Text className='text-foreground text-base font-semibold'>{label}</Text>
            <TextInput
                className={cn(
                    'w-full rounded-2xl border border-border bg-background px-4 py-4',
                    'text-base text-foreground',
                    'placeholder:text-foreground-secondary',
                    'focus:border-primary',
                )}
                value={value}
                onChangeText={onChangeText}
                placeholder={placeholder}
                textAlignVertical='center'
                secureTextEntry={secure}
                keyboardType={keyboardType}
                maxLength={maxLength}
                autoCapitalize={keyboardType === 'email-address' || secure ? 'none' : 'sentences'}
                autoCorrect={keyboardType !== 'email-address' && !secure}
                accessibilityLabel={label}
            />
        </View>
    );
}
