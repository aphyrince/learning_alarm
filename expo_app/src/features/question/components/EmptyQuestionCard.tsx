import { View, Text } from 'react-native';
import { UseQueryResult } from '@tanstack/react-query';
import Question from '../types/Question';
import React from 'react';

type Props = Pick<UseQueryResult<Question[], Error>, 'isPending' | 'isError' | 'isSuccess'>;

export default React.memo(function EmptyQuestionCard({ isPending, isError, isSuccess }: Props) {
    return (
        <View className='items-center py-16'>
            {isPending && <Text className='text-foreground-secondary'>불러오는 중...</Text>}
            {isError && <Text className='text-danger'>문제를 불러오지 못했습니다.</Text>}
            {isSuccess && <Text className='text-foreground-secondary'>문제가 없습니다.</Text>}
        </View>
    );
});
