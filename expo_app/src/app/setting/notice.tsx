import PageHeader from '@/shared/PageHeader';
import PageLayout from '@/shared/PageLayout';
import { View, Text } from 'react-native';

export default function NoticeScreen() {
    return (
        <PageLayout>
            <PageHeader text='공지사항' />
            <Text className='text-foreground'>검색</Text>
            <Text className='text-foreground'>공지사항들</Text>
        </PageLayout>
    );
}
