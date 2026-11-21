import { View, Text, TouchableOpacity } from 'react-native';
import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { useLogin } from '../hooks/useLogin';
import { useUser } from '../hooks/useUser';

export default function UserCard() {
    const user = useUser().data;
    if (!user) {
        router.replace('/user/login');
    }

    const primary = useUnstableNativeVariable('--color-primary');

    return (
        <TouchableOpacity
            className='flex flex-row items-center py-4'
            onPress={() => router.push('/user/profile')}
        >
            <Text className='flex-1 text-foreground text-3xl'>사용자 이름</Text>
            <ChevronRight size={20} color={primary} />
        </TouchableOpacity>
    );
}
