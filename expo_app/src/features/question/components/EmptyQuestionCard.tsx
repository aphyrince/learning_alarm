import { View, Text } from 'react-native';
import { UseQueryResult } from '@tanstack/react-query';
import Question from '../types/Question';
import React from 'react';
import { useTranslation } from '@/features/settings/hooks/useTranslation';

type Props = Pick<UseQueryResult<Question[], Error>, 'isPending' | 'isError' | 'isSuccess'>;

export default React.memo(function EmptyQuestionCard({ isPending, isError, isSuccess }: Props) {
    const { t } = useTranslation();
    return (
        <View className='items-center py-16'>
            {isPending && <Text className='text-foreground-secondary'>{t('common.loading')}</Text>}
            {isError && <Text className='text-danger'>{t('question.loadFailed')}</Text>}
            {isSuccess && <Text className='text-foreground-secondary'>{t('question.empty')}</Text>}
        </View>
    );
});
