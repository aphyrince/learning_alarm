import { View, Text } from 'react-native';
import React from 'react';

export default function AlarmCard() {
    return (
        <View className='bg-surface p-4 gap-1 rounded-xl'>
            <Text className='text-foreground'>알람 카드</Text>
            <Text className='text-foreground text-2xl font-bold'>8:00 AM</Text>
            <View className='w-full h-[1px] bg-secondary' />
            <Text className='text-foreground-secondary'>학습 주제 : 돼지</Text>
        </View>
    );
}
