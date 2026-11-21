import { Text, TouchableOpacity } from 'react-native';
import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { useUser } from '../hooks/useUser';

export default function UserCard() {
    const primary = useUnstableNativeVariable('--color-primary');
    const { data: user } = useUser();

    return (
        <TouchableOpacity
            className='flex flex-row items-center py-4'
            onPress={() => router.push(`/user/${user ? 'profile' : 'login'}`)}
        >
            {user ? (
                <Text className='flex-1 text-foreground text-3xl'>사용자 이름</Text>
            ) : (
                <Text className='flex-1 text-foreground text-3xl'>로그인</Text>
            )}

            <ChevronRight size={20} color={primary} />
        </TouchableOpacity>
    );
}
