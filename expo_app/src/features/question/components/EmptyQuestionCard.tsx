import { View } from 'react-native';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import Text from '@/shared/Text';

interface Props {
    isPending: boolean;
    isError: boolean;
}

export default function EmptyQuestionCard({ isPending, isError }: Props) {
    const { t } = useTranslation();
    return (
        <View className='items-center py-16'>
            {isPending ? (
                <Text className='text-foreground-secondary'>{t('common.loading')}</Text>
            ) : isError ? (
                <Text className='text-danger'>{t('question.loadFailed')}</Text>
            ) : (
                <Text className='text-foreground-secondary'>{t('question.empty')}</Text>
            )}
        </View>
    );
}
