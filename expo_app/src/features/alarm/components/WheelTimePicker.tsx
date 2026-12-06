import { useEffect, useRef } from 'react';
import {
    NativeScrollEvent, NativeSyntheticEvent, ScrollView, type ScrollViewInstance, Text, View,
} from 'react-native';
import { from12Hour, parseTime, to12Hour, toTimeString, type DayPeriod } from '../utils/time';

const ITEM_HEIGHT = 44;
const VISIBLE_ROWS = 5;
const REPEAT = 9; // 반복 목록으로 끝없이 도는 것처럼 보이게 한다.

interface WheelProps<T extends string | number> {
    items: readonly T[];
    value: T;
    format?: (item: T) => string;
    loop?: boolean;
    onChange: (item: T) => void;
    accessibilityLabel: string;
}

// 스냅되는 세로 스크롤 목록. 가운데 줄에 맞춰 멈춘 항목이 선택값이다.
function Wheel<T extends string | number>({
    items, value, format = String, loop = false, onChange, accessibilityLabel,
}: WheelProps<T>) {
    const scroll = useRef<ScrollViewInstance>(null);
    const count = items.length;
    const repeats = loop ? REPEAT : 1;
    const base = loop ? Math.floor(REPEAT / 2) * count : 0;
    const selected = useRef(items.indexOf(value));

    useEffect(() => {
        const index = items.indexOf(value);
        selected.current = index;
        scroll.current?.scrollTo({ y: (base + index) * ITEM_HEIGHT, animated: false });
    }, [items, value, base]);

    const settle = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        const row = Math.max(0, Math.min(count * repeats - 1, Math.round(event.nativeEvent.contentOffset.y / ITEM_HEIGHT)));
        const index = row % count;
        if (loop) scroll.current?.scrollTo({ y: (base + index) * ITEM_HEIGHT, animated: false });
        if (index !== selected.current) {
            selected.current = index;
            onChange(items[index]!);
        }
    };

    return (
        <View style={{ height: ITEM_HEIGHT * VISIBLE_ROWS, width: 72 }} accessibilityLabel={accessibilityLabel}>
            <ScrollView
                ref={scroll}
                nestedScrollEnabled
                showsVerticalScrollIndicator={false}
                snapToInterval={ITEM_HEIGHT}
                decelerationRate='fast'
                contentOffset={{ x: 0, y: (base + Math.max(0, items.indexOf(value))) * ITEM_HEIGHT }}
                contentContainerStyle={{ paddingVertical: ITEM_HEIGHT * Math.floor(VISIBLE_ROWS / 2) }}
                onMomentumScrollEnd={settle}
                onScrollEndDrag={(event) => {
                    // 속도가 없이 놓으면 모멘텀 이벤트가 오지 않으므로 직접 확정한다.
                    if (Math.abs(event.nativeEvent.velocity?.y ?? 0) < 0.05) settle(event);
                }}
            >
                {Array.from({ length: count * repeats }, (_, row) => (
                    <View key={row} style={{ height: ITEM_HEIGHT }} className='items-center justify-center'>
                        <Text className='text-foreground text-2xl'>{format(items[row % count]!)}</Text>
                    </View>
                ))}
            </ScrollView>
            <View
                pointerEvents='none'
                style={{ top: ITEM_HEIGHT * Math.floor(VISIBLE_ROWS / 2), height: ITEM_HEIGHT }}
                className='absolute left-0 right-0 border-y border-primary'
            />
        </View>
    );
}

const periods: readonly DayPeriod[] = ['오전', '오후'];
const hours = Array.from({ length: 12 }, (_, index) => index + 1);
const minutes = Array.from({ length: 60 }, (_, index) => index);

interface Props {
    value: string; // 07:30
    onChange: (time: string) => void;
}

// 오전/오후, 시, 분을 휠로 돌려 고르는 시간 선택기.
export default function WheelTimePicker({ value, onChange }: Props) {
    const time = parseTime(value);
    const { period, hour } = to12Hour(time.hour);

    return (
        <View className='flex flex-row items-center justify-center gap-2'>
            <Wheel
                accessibilityLabel='오전 오후'
                items={periods}
                value={period}
                onChange={(next) => onChange(toTimeString({ ...time, hour: from12Hour(next, hour) }))}
            />
            <Wheel
                accessibilityLabel='시'
                items={hours}
                value={hour}
                loop
                onChange={(next) => onChange(toTimeString({ ...time, hour: from12Hour(period, next) }))}
            />
            <Text className='text-foreground text-3xl font-bold'>:</Text>
            <Wheel
                accessibilityLabel='분'
                items={minutes}
                value={time.minute}
                loop
                format={(minute) => String(minute).padStart(2, '0')}
                onChange={(next) => onChange(toTimeString({ ...time, minute: next }))}
            />
        </View>
    );
}
