import { Text, TouchableOpacity } from 'react-native';
import { LoaderCircle } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import cn from '@/lib/utils/cn';

interface Props {
    isPending?: boolean;
    text: string;
    onPress: () => void;
    // primary: 주요 동작, outline: 부가 동작, danger: 되돌릴 수 없는 동작
    variant?: 'primary' | 'outline' | 'danger';
    size?: 'md' | 'lg';
    disabled?: boolean;
}

const containerStyle = {
    primary: 'bg-primary',
    outline: 'border border-border',
    danger: 'border border-danger',
};

const textStyle = {
    primary: 'text-primary-foreground',
    outline: 'text-primary',
    danger: 'text-danger',
};

export default function ConFirmButton({
    isPending = false,
    text,
    onPress,
    variant = 'primary',
    size = 'lg',
    disabled = false,
}: Props) {
    const spinnerColor = useUnstableNativeVariable(
        variant === 'primary' ? '--color-primary-foreground' : '--color-primary',
    );
    const inactive = disabled || isPending;

    return (
        <TouchableOpacity
            onPress={onPress}
            disabled={inactive}
            className={cn(
                'items-center w-full rounded-full',
                size === 'lg' ? 'p-4' : 'p-3',
                containerStyle[variant],
                disabled && 'opacity-40',
            )}
        >
            {isPending ? (
                <LoaderCircle size={size === 'lg' ? 30 : 24} color={spinnerColor} />
            ) : (
                <Text
                    className={cn(
                        'font-bold',
                        size === 'lg' ? 'text-3xl' : 'text-lg',
                        textStyle[variant],
                    )}
                >
                    {text}
                </Text>
            )}
        </TouchableOpacity>
    );
}
