import { View } from 'react-native';
import React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import PageLayout from '@/shared/PageLayout';
import Text from '@/shared/Text';

export default function StatisticsScreen() {
    return (
        <PageLayout>
            <Text className='flex-1 text-foreground text-3xl'>MyPage</Text>
        </PageLayout>
    );
}
