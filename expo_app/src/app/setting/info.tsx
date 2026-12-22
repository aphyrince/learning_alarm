import { Platform, ScrollView, View } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import PageLayout from '@/shared/PageLayout';
import HorizonLine from '@/shared/HorizonLine';
import InfoRow from '@/shared/InfoRow';
import Text from '@/shared/Text';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import LinkRow from '@/features/settings/components/LinkRow';
import SettingCard from '@/features/settings/components/SettingCard';

// 스토어·약관·문의 주소는 EXPO_PUBLIC_ 환경 변수로 설정한다. 없으면 해당 항목은 비활성화된다.
const storeUrl = process.env.EXPO_PUBLIC_STORE_URL;
const termsUrl = process.env.EXPO_PUBLIC_TERMS_URL;
const privacyUrl = process.env.EXPO_PUBLIC_PRIVACY_URL;
const supportEmail = process.env.EXPO_PUBLIC_SUPPORT_EMAIL;

const version = Constants.expoConfig?.version ?? '-';
const system = `${Device.osName ?? Platform.OS} ${Device.osVersion ?? ''}`.trim();

export default function InfoScreen() {
    const { t } = useTranslation();
    const appName = Constants.expoConfig?.name ?? t('user.brand');
    // 문의를 확인할 때 필요한 버전 정보를 메일에 미리 적어 둔다.
    const contactUrl =
        supportEmail &&
        `mailto:${supportEmail}?subject=${encodeURIComponent(`[${appName}] ${t('info.contact')}`)}` +
            `&body=${encodeURIComponent(`\n\n---\n${appName} ${version} / ${system}`)}`;

    return (
        <PageLayout title={t('setting.info')}>
            <ScrollView contentContainerClassName='pb-16'>
                <View className='items-center gap-2 py-8'>
                    <Text className='text-primary text-4xl font-bold'>{appName}</Text>
                    <Text className='text-foreground-secondary text-center'>
                        {t('info.description')}
                    </Text>
                </View>
                <View className='px-2'>
                    <InfoRow label={t('info.version')} value={version} />
                    <InfoRow label={t('info.system')} value={system} />
                    <HorizonLine />
                    <LinkRow text={t('info.rate')} url={storeUrl} />
                    <HorizonLine />
                    <LinkRow text={t('info.contact')} url={contactUrl} />
                    <HorizonLine />
                    <LinkRow text={t('info.terms')} url={termsUrl} />
                    <HorizonLine />
                    <LinkRow text={t('info.privacy')} url={privacyUrl} />
                    <HorizonLine />
                    <SettingCard text={t('info.licenses')} uri='/setting/licenses' />
                    <HorizonLine />
                    <Text className='text-foreground-secondary pt-6'>{t('info.aiNotice')}</Text>
                </View>
            </ScrollView>
        </PageLayout>
    );
}
