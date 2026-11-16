import { View, Text } from 'react-native';
import React from 'react';
import PageLayout from '@/shared/PageLayout';
import PageHeader from '@/shared/PageHeader';

export default function QuizScreen() {
    return (
        <PageLayout>
            <PageHeader text='문제 기록' />
            <View>
                <Text className='text-foreground'>문제 분야</Text>
                <Text className='text-foreground'>난이도</Text>
                <Text className='text-foreground'>생성 일시</Text>
                <Text className='text-foreground'>프롬프트</Text>
                <Text className='text-foreground'>문제 내용</Text>
                <Text className='text-foreground'>선택지들</Text>
                <Text className='text-foreground'>정답</Text>
                <Text className='text-foreground'>해설</Text>
            </View>
            <View>
                <Text className='text-foreground'>내가 제출한 답</Text>
                <Text className='text-foreground'>정답 여부</Text>
                <Text className='text-foreground'>풀이 일시</Text>
                <Text className='text-foreground'>풀이 시간(초)</Text>
            </View>
        </PageLayout>
    );
}
