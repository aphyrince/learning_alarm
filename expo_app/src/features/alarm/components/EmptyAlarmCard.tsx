import { View, Text } from 'react-native';
import React from 'react';

export default React.memo(function EmptyAlarmCard() {
    return (
        <View className='items-center py-16 gap-2'>
            <Text className='text-foreground text-xl'>등록된 알람이 없습니다.</Text>
            <Text className='text-foreground-secondary'>+ 버튼을 눌러 알람을 추가해 보세요.</Text>
        </View>
    );
});
