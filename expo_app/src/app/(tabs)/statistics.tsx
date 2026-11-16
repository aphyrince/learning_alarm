import { View, Text } from 'react-native';
import React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function StatisticsScreen() {
    return (
        <SafeAreaView className='bg-background' edges={['top']}>
            <View className='w-full h-full bg-background p-4 pb-0 gap-4 overflow-auto'>
                <Text className='flex-1 text-foreground text-3xl'>MyPage</Text>
            </View>
        </SafeAreaView>
    );
}
