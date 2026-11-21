import { Text, TouchableOpacity } from 'react-native';
import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { useUser } from '../hooks/useUser';

export default function UserCard() {
    const primary = useUnstableNativeVariable('--color-primary');
    const user = useUser().data;

    return (
        <TouchableOpacity
            className='flex flex-row items-center py-4'
            onPress={() => router.push(`/user/${user ? 'profile' : 'login'}`)}
        >
            <Text className='flex-1 text-foreground text-3xl'>{user ? user.name : '로그인'}</Text>

            <ChevronRight size={20} color={primary} />
        </TouchableOpacity>
    );
}
