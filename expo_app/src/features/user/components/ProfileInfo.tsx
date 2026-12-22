import { View } from 'react-native';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import InfoRow from '@/shared/InfoRow';
import { useUser } from '../hooks/useUser';

// 설정 화면에 보여 주는 계정 정보.
export default function ProfileInfo() {
    const { t } = useTranslation();
    const { data: user } = useUser();

    if (!user) return null;

    return (
        <View>
            <InfoRow label={t('user.email')} value={user.email ?? '-'} />
        </View>
    );
}
