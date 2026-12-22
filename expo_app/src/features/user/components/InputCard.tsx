import { useState } from 'react';
import { View, TextInput, TouchableOpacity, type KeyboardTypeOptions } from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import cn from '@/lib/utils/cn';
import Text from '@/shared/Text';

interface Props {
    label: string;
    value: string;
    onChangeText: (text: string) => void;
    placeholder?: string;
    // 입력한 내용을 가린다. 오른쪽 버튼으로 잠시 볼 수 있다.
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
    const { t } = useTranslation();
    const iconColor = useUnstableNativeVariable('--color-foreground-secondary');
    const [visible, setVisible] = useState(false);

    return (
        <View className='gap-2'>
            <Text className='text-foreground text-base font-semibold'>{label}</Text>
            <View className='justify-center'>
                <TextInput
                    className={cn(
                        'w-full rounded-2xl border border-border bg-background px-4 py-4',
                        'text-base text-foreground',
                        'placeholder:text-foreground-secondary',
                        'focus:border-primary',
                        secure && 'pr-16',
                    )}
                    value={value}
                    onChangeText={onChangeText}
                    placeholder={placeholder}
                    textAlignVertical='center'
                    secureTextEntry={secure && !visible}
                    keyboardType={keyboardType}
                    maxLength={maxLength}
                    autoCapitalize={
                        keyboardType === 'email-address' || secure ? 'none' : 'sentences'
                    }
                    autoCorrect={keyboardType !== 'email-address' && !secure}
                    accessibilityLabel={label}
                />
                {secure && (
                    <TouchableOpacity
                        className='absolute right-0 top-0 bottom-0 w-14 items-center justify-center'
                        accessibilityRole='button'
                        accessibilityLabel={t(visible ? 'user.hidePassword' : 'user.showPassword')}
                        onPress={() => setVisible((current) => !current)}
                    >
                        {visible ? (
                            <Eye size={22} color={iconColor} />
                        ) : (
                            <EyeOff size={22} color={iconColor} />
                        )}
                    </TouchableOpacity>
                )}
            </View>
        </View>
    );
}
