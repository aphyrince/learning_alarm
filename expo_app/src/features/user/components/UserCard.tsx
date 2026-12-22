import { TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { ChevronRight, UserRound } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import { useUser } from '../hooks/useUser';
import Text from '@/shared/Text';

// 설정 화면 상단의 사용자 정보. 로그인하지 않았으면 로그인 화면으로 이동한다.
export default function UserCard() {
    const { t } = useTranslation();
    const primary = useUnstableNativeVariable('--color-primary');
    const secondary = useUnstableNativeVariable('--color-foreground-secondary');
    const user = useUser().data;

    if (user) {
        return (
            <View className='flex-row items-center gap-4'>
                <View className='size-16 rounded-full bg-primary items-center justify-center'>
                    <Text className='text-primary-foreground text-2xl font-bold'>
                        {Array.from(user.name)[0]?.toUpperCase()}
                    </Text>
                </View>
                <View className='flex-1 gap-1'>
                    <Text className='text-foreground text-2xl font-bold' numberOfLines={1}>
                        {user.name}
                    </Text>
                    {user.email && (
                        <Text className='text-foreground-secondary text-base' numberOfLines={1}>
                            {user.email}
                        </Text>
                    )}
                </View>
            </View>
        );
    }

    return (
        <TouchableOpacity
            className='flex-row items-center gap-4'
            accessibilityRole='button'
            onPress={() => router.push('/user/login')}
        >
            <View className='size-16 rounded-full bg-background items-center justify-center'>
                <UserRound size={28} color={primary} />
            </View>
            <View className='flex-1 gap-1'>
                <Text className='text-foreground text-2xl font-bold'>{t('user.login')}</Text>
                <Text className='text-foreground-secondary text-base'>{t('user.loginHint')}</Text>
            </View>
            <ChevronRight size={20} color={secondary} />
        </TouchableOpacity>
    );
}
