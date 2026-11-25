import { Text, TouchableOpacity } from 'react-native';
import PageLayout from '@/shared/PageLayout';
import PageHeader from '@/shared/PageHeader';
import { useState } from 'react';
import { getBalance } from '@/features/coin/api/balance';
import { useUser } from '@/features/user/hooks/useUser';
import { getTransactions } from '@/features/coin/api/transactions';
import { getPaymentList } from '@/features/coin/api/payments';

export default function CoinDetailScreen() {
    const [balance, setBalance] = useState(0);
    const { data: user } = useUser();

    if (!user) {
        return (
            <PageLayout>
                <PageHeader text='내 코인' />
                <Text className='text-foreground'>실패!</Text>
            </PageLayout>
        );
    }

    const handleGetBalance = async () => {
        console.log('getBalance click!');
        console.log(user.id);

        const retBalance = await getBalance();
        setBalance(retBalance);
    };

    const handleGetTransactions = async () => {
        console.log('getTransactions click!');
        console.log(user.id);

        const transactions = await getTransactions();
    };

    const handleGetPayments = async () => {
        console.log('getPayments click!');
        console.log(user.id);

        await getPaymentList();
    };

    return (
        <PageLayout>
            <PageHeader text='내 코인' />
            <Text className='text-foreground'>내 코인 잔액</Text>
            <Text className='text-foreground'>{balance}</Text>

            <TouchableOpacity onPress={handleGetBalance}>
                <Text className='text-foreground'>코인 잔액 확인</Text>
            </TouchableOpacity>

            <TouchableOpacity onPress={handleGetTransactions}>
                <Text className='text-foreground'>코인 거래 내역</Text>
            </TouchableOpacity>

            <TouchableOpacity onPress={handleGetPayments}>
                <Text className='text-foreground'>코인 결제 목록</Text>
            </TouchableOpacity>

            <Text className='text-foreground'>코인 내역</Text>
        </PageLayout>
    );
}
