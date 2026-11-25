import { Text, View } from 'react-native';
import Constants from 'expo-constants';
import PageLayout from '@/shared/PageLayout';
import PageHeader from '@/shared/PageHeader';
import HorizonLine from '@/shared/HorizonLine';
import LinkRow from '@/features/settings/components/LinkRow';

// 스토어·약관 주소는 EXPO_PUBLIC_ 환경 변수로 설정한다. 없으면 해당 항목은 비활성화된다.
const storeUrl = process.env.EXPO_PUBLIC_STORE_URL;
const termsUrl = process.env.EXPO_PUBLIC_TERMS_URL;
const privacyUrl = process.env.EXPO_PUBLIC_PRIVACY_URL;

export default function InfoScreen() {
    return (
        <PageLayout>
            <PageHeader text='앱 정보' />
            <View className='items-center gap-2 py-8'>
                <Text className='text-primary text-4xl font-bold'>
                    {Constants.expoConfig?.name ?? '러닝 알람'}
                </Text>
                <Text className='text-foreground-secondary'>
                    버전 {Constants.expoConfig?.version ?? '-'}
                </Text>
            </View>
            <View className='px-2'>
                <HorizonLine />
                <LinkRow text='앱 평가하러 가기' url={storeUrl} />
                <HorizonLine />
                <LinkRow text='이용 약관' url={termsUrl} />
                <HorizonLine />
                <LinkRow text='개인정보 보호 정책' url={privacyUrl} />
                <HorizonLine />
            </View>
        </PageLayout>
    );
}
