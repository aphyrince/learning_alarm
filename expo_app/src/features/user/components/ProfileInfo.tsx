import { Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import InfoRow from '@/shared/InfoRow';
import { useUser } from '../hooks/useUser';
import { useEmailStatus } from '../hooks/useEmailVerification';

// 설정 화면에 보여 주는 계정 정보(이메일, 인증 여부, 가입일).
export default function ProfileInfo() {
    const { t, locale } = useTranslation();
    const { data: user } = useUser();
    const emailStatus = useEmailStatus(!!user?.email);

    if (!user) return null;

    return (
        <View>
            <InfoRow label={t('user.email')} value={user.email ?? '-'} />
            {user.email && emailStatus.data?.deliveryAvailable && (
                <View className='flex flex-row items-center py-3'>
                    <Text className='text-foreground-secondary w-24'>
                        {t('profile.emailStatus')}
                    </Text>
                    {emailStatus.data.verified ? (
                        <Text className='text-foreground flex-1 text-lg'>
                            {t('profile.verified')}
                        </Text>
                    ) : (
                        <TouchableOpacity
                            className='flex-1'
                            onPress={() => router.push('/user/verify-email')}
                        >
                            <Text className='text-primary text-lg'>{t('profile.verify')}</Text>
                        </TouchableOpacity>
                    )}
                </View>
            )}
            <InfoRow
                label={t('profile.joinedAt')}
                value={user.createdAt.toLocaleDateString(locale)}
            />
        </View>
    );
}
