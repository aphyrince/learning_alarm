import { TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import { useUser } from '../hooks/useUser';
import Text from '@/shared/Text';

// 설정 화면 상단의 사용자 정보. 로그인하지 않았으면 로그인 화면으로 이동한다.
export default function UserCard() {
    const { t } = useTranslation();
    const primary = useUnstableNativeVariable('--color-primary');
    const user = useUser().data;

    if (user) {
        return (
            <View className='flex flex-row items-center gap-4 py-4'>
                <View className='size-16 rounded-full bg-primary items-center justify-center'>
                    <Text className='text-primary-foreground text-3xl font-bold'>
                        {user.name.charAt(0)}
                    </Text>
                </View>
                <Text className='flex-1 text-foreground text-3xl' numberOfLines={1}>
                    {user.name}
                </Text>
            </View>
        );
    }

    return (
        <TouchableOpacity
            className='flex flex-row items-center py-4'
            onPress={() => router.push('/user/login')}
        >
            <Text className='flex-1 text-foreground text-3xl'>{t('user.login')}</Text>
            <ChevronRight size={20} color={primary} />
        </TouchableOpacity>
    );
}
