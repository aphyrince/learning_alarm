import { Text } from 'react-native';
import PageLayout from '@/shared/PageLayout';
import PageHeader from '@/shared/PageHeader';

export default function CoinDetailScreen() {
    return (
        <PageLayout>
            <PageHeader text='내 코인' />
            <Text className='text-foreground'>내 코인 잔액</Text>

            <Text className='text-foreground'>코인 내역</Text>
        </PageLayout>
    );
}
