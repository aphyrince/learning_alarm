import Animated, { FadeInDown, FadeOutLeft, LinearTransition } from 'react-native-reanimated';
import { useAlarms } from '../hooks/useAlarms';
import AlarmCard from './AlarmCard';
import EmptyAlarmCard from './EmptyAlarmCard';
import useAlarmReordering from '../hooks/useAlarmReordering';
import AlarmListHeader from './AlarmListHeader';
import { useTabBarInset } from '@/shared/useTabBarInset';

export default function AlarmList() {
    const { alarms, toggle, remove, move } = useAlarms();
    const reordering = useAlarmReordering((s) => s.reordering);
    // 탭 바와 그 위의 알람 추가 버튼에 마지막 카드가 가리지 않게 한다.
    const bottomInset = useTabBarInset(96);

    // 사용자가 정한 순서대로 보여 준다.
    return (
        <Animated.FlatList
            data={alarms}
            keyExtractor={(alarm) => alarm.id}
            extraData={reordering}
            itemLayoutAnimation={LinearTransition}
            renderItem={({ item, index }) => (
                <Animated.View
                    entering={FadeInDown.delay(Math.min(index, 8) * 40)}
                    exiting={FadeOutLeft}
                >
                    <AlarmCard
                        alarm={item}
                        onToggle={toggle}
                        onRemove={remove}
                        reorder={
                            reordering
                                ? {
                                      canMoveUp: index > 0,
                                      canMoveDown: index < alarms.length - 1,
                                      onMove: (offset) => move(item.id, offset),
                                  }
                                : undefined
                        }
                    />
                </Animated.View>
            )}
            contentInsetAdjustmentBehavior='automatic'
            contentContainerStyle={{ gap: 16, paddingBottom: bottomInset }}
            ListHeaderComponent={AlarmListHeader}
            ListEmptyComponent={<EmptyAlarmCard />}
        />
    );
}
