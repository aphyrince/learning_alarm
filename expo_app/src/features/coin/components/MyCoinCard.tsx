import { Text, TouchableOpacity } from 'react-native';
import { router } from 'expo-router';
import { CircleLetterC } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';

export default function MyCoinCard() {
    const primary = useUnstableNativeVariable('--color-primary');

    return (
        <TouchableOpacity
            className='flex flex-row items-center gap-2 py-2'
            onPress={() => router.push('/coin/detail')}
        >
            <Text className='text-foreground flex-1 text-xl'>내 코인</Text>
            <CircleLetterC size={20} color={primary} />
            <Text className='text-foreground text-xl'>300</Text>
        </TouchableOpacity>
    );
}
