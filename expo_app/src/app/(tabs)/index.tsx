import { View, Text, FlatList } from 'react-native';
import React from 'react';
import AlarmCard from '@/features/alarm/components/AlarmCard';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function HomeScreen() {
    return (
        <SafeAreaView className='bg-background' edges={['top']}>
            <View className='w-full h-full bg-background p-4 pb-0 gap-4 overflow-auto'>
                <FlatList
                    data={[1, 2, 3, 4, 5, 6, 7, 8]}
                    renderItem={() => <AlarmCard />}
                    contentContainerStyle={{ gap: 16 }}
                />
            </View>
        </SafeAreaView>
    );
}
