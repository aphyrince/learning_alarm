import { useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import PageLayout from '@/shared/PageLayout';
import PageHeader from '@/shared/PageHeader';
import ConFirmButton from '@/features/user/components/ConFirmButton';
import BalanceCard from '@/features/coin/components/BalanceCard';
import { useCoin } from '@/features/coin/hooks/useCoin';
import cn from '@/lib/utils/cn';

const formatDate = (date: Date) =>
    date.toLocaleString('ko-KR', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });

export default function CoinDetailScreen() {
    const { balance, transactions } = useCoin();
    const [refreshing, setRefreshing] = useState(false);

    const refresh = async () => {
        setRefreshing(true);
        await Promise.allSettled([balance.refetch(), transactions.refetch()]);
        setRefreshing(false);
    };

    // 최신 내역이 위로 오도록 정렬한다.
    const items = [...(transactions.data ?? [])].sort(
        (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    );

    return (
        <PageLayout>
            <PageHeader text='내 코인' />
            <BalanceCard balance={balance.data} isError={balance.isError}>
                <ConFirmButton size='md' text='충전하기' onPress={() => router.push('/coin/charge')} />
            </BalanceCard>

            <Text className='text-foreground text-xl'>코인 내역</Text>
            {transactions.isPending && (
                <Text className='text-foreground-secondary'>불러오는 중...</Text>
            )}
            {transactions.isError && (
                <Text className='text-danger'>내역을 불러오지 못했습니다.</Text>
            )}
            {transactions.isSuccess && items.length === 0 && (
                <Text className='text-foreground-secondary'>코인 내역이 없습니다.</Text>
            )}
            <ScrollView
                contentContainerClassName='gap-2 pb-16'
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
            >
                {items.map((item) => (
                    <View
                        key={item.id}
                        className='flex flex-row items-center p-4 rounded-2xl bg-surface'
                    >
                        <View className='flex-1 gap-1'>
                            <Text className='text-foreground text-lg'>{item.description}</Text>
                            <Text className='text-foreground-secondary'>
                                {formatDate(item.createdAt)}
                            </Text>
                        </View>
                        <Text
                            className={cn(
                                'text-xl font-bold',
                                item.amount >= 0 ? 'text-primary' : 'text-danger',
                            )}
                        >
                            {item.amount > 0 ? '+' : ''}
                            {item.amount}
                        </Text>
                    </View>
                ))}
            </ScrollView>
        </PageLayout>
    );
}
