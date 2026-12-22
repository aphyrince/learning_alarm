import { View } from 'react-native';
import Constants from 'expo-constants';
import PageLayout from '@/shared/PageLayout';
import HorizonLine from '@/shared/HorizonLine';
import Text from '@/shared/Text';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import LinkRow from '@/features/settings/components/LinkRow';

// 스토어·약관 주소는 EXPO_PUBLIC_ 환경 변수로 설정한다. 없으면 해당 항목은 비활성화된다.
const storeUrl = process.env.EXPO_PUBLIC_STORE_URL;
const termsUrl = process.env.EXPO_PUBLIC_TERMS_URL;
const privacyUrl = process.env.EXPO_PUBLIC_PRIVACY_URL;

export default function InfoScreen() {
    const { t } = useTranslation();
    return (
        <PageLayout title={t('setting.info')}>
            <View className='items-center gap-2 py-8'>
                <Text className='text-primary text-4xl font-bold'>
                    {Constants.expoConfig?.name ?? t('user.brand')}
                </Text>
                <Text className='text-foreground-secondary'>
                    {t('info.version', { version: Constants.expoConfig?.version ?? '-' })}
                </Text>
            </View>
            <View className='px-2'>
                <HorizonLine />
                <LinkRow text={t('info.rate')} url={storeUrl} />
                <HorizonLine />
                <LinkRow text={t('info.terms')} url={termsUrl} />
                <HorizonLine />
                <LinkRow text={t('info.privacy')} url={privacyUrl} />
                <HorizonLine />
            </View>
        </PageLayout>
    );
}
