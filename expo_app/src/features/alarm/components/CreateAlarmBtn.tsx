import { TouchableOpacity } from 'react-native';
import { router } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';

export default function CreateAlarmBtn() {
    const primaryForeground = useUnstableNativeVariable('--color-primary-foreground');

    return (
        <TouchableOpacity
            className='absolute bottom-4 right-4 bg-primary size-16 rounded-full items-center justify-center'
            onPress={() => router.push('/alarm/create')}
        >
            <Plus size={28} color={primaryForeground} strokeWidth={3} />
        </TouchableOpacity>
    );
}
