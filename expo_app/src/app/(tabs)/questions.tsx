import { View, Text, FlatList } from 'react-native';
import React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';

import QuestionCard from '@/features/question/components/QuestionCard';

export default function QuestionsScreen() {
    return (
        <SafeAreaView className='bg-background' edges={['top']}>
            <View className='w-full h-full bg-background p-4 pb-0 gap-10 overflow-auto'>
                <FlatList
                    data={[1, 2, 3, 4, 5, 6, 7, 8]}
                    renderItem={() => <QuestionCard />}
                    contentContainerStyle={{ gap: 16 }}
                    ListHeaderComponent={
                        <View className='p-4'>
                            <Text className='text-foreground text-3xl font-semibold text-center'>
                                문제 기록
                            </Text>
                        </View>
                    }
                />
            </View>
        </SafeAreaView>
    );
}
