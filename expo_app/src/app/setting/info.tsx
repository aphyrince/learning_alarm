import { Text } from 'react-native';
import PageLayout from '@/shared/PageLayout';
import PageHeader from '@/shared/PageHeader';

export default function InfoScreen() {
    return (
        <PageLayout>
            <PageHeader text='' />
            <Text className='text-foreground'>앱 로고</Text>
            <Text className='text-foreground'>앱 버전</Text>
            <Text className='text-foreground'>앱 평가하러가기 버튼</Text>
            <Text className='text-foreground'>이용 약관</Text>
            <Text className='text-foreground'>개인정보 보호 정책</Text>
        </PageLayout>
    );
}
