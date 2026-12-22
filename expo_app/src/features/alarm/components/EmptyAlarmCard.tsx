import { View } from 'react-native';
import React from 'react';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import Text from '@/shared/Text';

export default React.memo(function EmptyAlarmCard() {
    const { t } = useTranslation();
    return (
        <View className='items-center py-16 gap-2'>
            <Text className='text-foreground text-xl'>{t('alarm.empty')}</Text>
            <Text className='text-foreground-secondary'>{t('alarm.emptyHint')}</Text>
        </View>
    );
});
