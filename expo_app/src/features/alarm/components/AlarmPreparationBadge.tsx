import { View } from 'react-native';
import React from 'react';
import { PreparationBadge } from '../hooks/useAlarmPreparation';
import cn from '@/lib/utils/cn';
import Text from '@/shared/Text';

interface Props {
    badge: PreparationBadge | null;
}

function AlarmPreparationBadge({ badge }: Props) {
    return (
        <>
            {badge && (
                <View className='flex flex-row'>
                    <Text
                        className={cn(
                            'font-bold',
                            badge.tone === 'success' && 'text-success',
                            badge.tone === 'danger' && 'text-danger',
                            badge.tone === 'progress' && 'text-primary',
                            badge.tone === 'muted' && 'text-foreground-secondary',
                        )}
                    >
                        {badge.label}
                        {badge.detail && (
                            <Text className='font-normal text-foreground-secondary'>
                                {' '}
                                · {badge.detail}
                            </Text>
                        )}
                    </Text>
                </View>
            )}
        </>
    );
}

export default React.memo(AlarmPreparationBadge);
