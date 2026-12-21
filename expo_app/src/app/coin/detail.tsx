import { useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import { formatDateTime } from '@/features/question/utils/attempts';
import PageLayout from '@/shared/PageLayout';
import ConFirmButton from '@/features/user/components/ConFirmButton';
import BalanceCard from '@/features/coin/components/BalanceCard';
import { useCoin } from '@/features/coin/hooks/useCoin';
import cn from '@/lib/utils/cn';

export default function CoinDetailScreen() {
    const { t, locale } = useTranslation();
    const { balance, transactions } = useCoin({ transactions: true });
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
        <PageLayout title={t('coin.mine')}>
            <BalanceCard balance={balance.data} isError={balance.isError}>
                <ConFirmButton
                    size='md'
                    text={t('coin.chargeAction')}
                    onPress={() => router.push('/coin/charge')}
                />
            </BalanceCard>

            <Text className='text-foreground text-xl'>{t('coin.history')}</Text>
            {transactions.isPending && (
                <Text className='text-foreground-secondary'>{t('common.loading')}</Text>
            )}
            {transactions.isError && (
                <Text className='text-danger'>{t('coin.historyFailed')}</Text>
            )}
            {transactions.isSuccess && items.length === 0 && (
                <Text className='text-foreground-secondary'>{t('coin.historyEmpty')}</Text>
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
                                {formatDateTime(item.createdAt, locale)}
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
