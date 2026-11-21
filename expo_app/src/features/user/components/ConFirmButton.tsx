import cn from '@/lib/utils/cn';
import { LoaderCircle } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { Text, TouchableOpacity } from 'react-native';

interface Props {
    isPending: boolean;
    text: string;
    onPress: () => void;
}

export default function ConFirmButton({ isPending, text, onPress }: Props) {
    const primary_foreground = useUnstableNativeVariable('--color-primary-foreground');

    return (
        <TouchableOpacity
            onPress={onPress}
            className={cn('items-center', 'p-4 rounded-full', 'bg-primary')}
        >
            {isPending ? (
                <LoaderCircle size={30} color={primary_foreground} />
            ) : (
                <Text className='text-3xl text-primary-foreground font-bold'>{text}</Text>
            )}
        </TouchableOpacity>
    );
}
