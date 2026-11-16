import { View, Text } from 'react-native';
import React from 'react';
import PageLayout from '@/shared/PageLayout';
import PageHeader from '@/shared/PageHeader';

export default function CoinChargeScreen() {
    return (
        <PageLayout>
            <PageHeader text='코인 충전' />
            <Text className='text-foreground'>현재 잔액</Text>
            <Text className='text-foreground'>구매 상품 목록</Text>
            <Text className='text-foreground'>결제 방법</Text>
            <Text className='text-foreground'>결제하기</Text>
        </PageLayout>
    );
}
