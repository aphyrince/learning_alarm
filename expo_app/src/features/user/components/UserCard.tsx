import { Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import { useUser } from '../hooks/useUser';

export default function UserCard() {
    const { t } = useTranslation();
    const primary = useUnstableNativeVariable('--color-primary');
    const user = useUser().data;

    return (
        <TouchableOpacity
            className='flex flex-row items-center py-4'
            onPress={() => router.push(`/user/${user ? 'profile' : 'login'}`)}
        >
            {user ? (
                <View className='flex-1 flex-row items-center gap-4'>
                    <View className='size-16 rounded-full bg-primary items-center justify-center'>
                        <Text className='text-primary-foreground text-3xl font-bold'>
                            {user.name.charAt(0)}
                        </Text>
                    </View>
                    <Text className='text-foreground text-3xl'>{user.name}</Text>
                </View>
            ) : (
                <Text className='flex-1 text-foreground text-3xl'>{t('user.login')}</Text>
            )}

            <ChevronRight size={20} color={primary} />
        </TouchableOpacity>
    );
}
