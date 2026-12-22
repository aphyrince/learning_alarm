import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import PageLayout from '@/shared/PageLayout';
import ConFirmButton from '@/features/user/components/ConFirmButton';
import BalanceCard from './BalanceCard';
import Text from '@/shared/Text';

interface Props {
    balance: number | undefined;
    balanceError: boolean;
    // 상품 목록 위에 보여 줄 로딩·오류 안내
    status?: ReactNode;
    products: ReactNode;
    // 결제 버튼 바로 위에 보여 줄 결과·진행 안내
    footerNote?: ReactNode;
    summary?: string;
    payDisabled: boolean;
    payPending: boolean;
    onPay: () => void;
}

// 코인 충전 화면의 공통 배치. 잔액과 상품은 스크롤하고, 결제 버튼은 하단에 고정한다.
export default function ChargeLayout({
    balance,
    balanceError,
    status,
    products,
    footerNote,
    summary,
    payDisabled,
    payPending,
    onPay,
}: Props) {
    const { t } = useTranslation();
    const { bottom } = useSafeAreaInsets();

    return (
        <PageLayout title={t('coin.charge')}>
            <ScrollView contentContainerClassName='gap-6 pb-8' showsVerticalScrollIndicator={false}>
                <BalanceCard balance={balance} isError={balanceError} />
                <View className='gap-3'>
                    <Text className='text-foreground text-xl font-semibold'>{t('coin.products')}</Text>
                    {status}
                    <View className='flex flex-row flex-wrap gap-3'>{products}</View>
                </View>
            </ScrollView>
            <View className='gap-3 pt-2' style={{ paddingBottom: bottom + 8 }}>
                {footerNote}
                {summary ? (
                    <Text className='text-foreground-secondary text-center'>{summary}</Text>
                ) : null}
                <ConFirmButton
                    isPending={payPending}
                    disabled={payDisabled}
                    text={t('coin.pay')}
                    onPress={onPay}
                />
            </View>
        </PageLayout>
    );
}
