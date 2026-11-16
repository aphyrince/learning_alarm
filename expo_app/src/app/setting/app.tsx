import PageHeader from '@/shared/PageHeader';
import PageLayout from '@/shared/PageLayout';
import { View, Text } from 'react-native';

export default function AppSettingScreen() {
    return (
        <PageLayout>
            <PageHeader text='앱 설정' />
            <Text className='text-foreground'>폰트 크기</Text>
            <Text className='text-foreground'>언어 설정</Text>
            <Text className='text-foreground'>알림 설정</Text>
        </PageLayout>
    );
}
