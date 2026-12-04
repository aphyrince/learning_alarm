import { useState } from 'react';
import { ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { usesNativeAlarm } from '../../../../modules/alarm-module/src';
import { Check } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import cn from '@/lib/utils/cn';
import type { AlarmInput } from '../hooks/useAlarmStore';
import { dayLabels, displayDayOrder } from '../utils/time';
import TimeStepper from './TimeStepper';

const difficulties = ['쉬움', '보통', '어려움'];

export const defaultAlarmInput: AlarmInput = {
    time: '07:00',
    repeatDays: [],
    isEnabled: true,
    memo: '',
    studyPrompt: '',
    difficulty: '보통',
    challengePercent: 0,
};

interface Props {
    initial?: AlarmInput;
    onSubmit: (input: AlarmInput) => void;
    children?: React.ReactNode;
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
    return (
        <TouchableOpacity
            className={cn(
                'px-4 py-2 rounded-full border',
                selected ? 'bg-primary border-primary' : 'border-border',
            )}
            onPress={onPress}
        >
            <Text className={selected ? 'text-primary-foreground font-bold' : 'text-foreground'}>
                {label}
            </Text>
        </TouchableOpacity>
    );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <View className='gap-2'>
            <Text className='text-foreground-secondary'>{label}</Text>
            {children}
        </View>
    );
}

const inputStyle = 'w-full py-2 text-xl text-foreground border-b border-border focus:border-primary';

// 알람 추가·수정 화면이 함께 쓰는 입력 폼.
export default function AlarmForm({ initial = defaultAlarmInput, onSubmit, children }: Props) {
    const primaryForeground = useUnstableNativeVariable('--color-primary-foreground');
    const [form, setForm] = useState(initial);
    const [challengePercent, setChallengePercent] = useState(String(initial.challengePercent ?? 0));
    const [showError, setShowError] = useState(false);
    const studyPromptMissing = form.studyPrompt.trim() === '';
    const challengeValid = /^\d{1,3}$/.test(challengePercent) && Number(challengePercent) <= 100;

    const toggleDay = (day: number) =>
        setForm((prev) => ({
            ...prev,
            repeatDays: prev.repeatDays.includes(day)
                ? prev.repeatDays.filter((value) => value !== day)
                : [...prev.repeatDays, day].sort(),
        }));

    const submit = () => {
        if (studyPromptMissing || !challengeValid) {
            setShowError(true);
            return;
        }
        onSubmit({ ...form, memo: form.memo?.trim(), studyPrompt: form.studyPrompt.trim(), challengePercent: Number(challengePercent) });
    };

    return (
        <View className='flex-1'>
            <ScrollView
                contentContainerClassName='gap-6 pb-32'
                keyboardShouldPersistTaps='handled'
                showsVerticalScrollIndicator={false}
            >
                <Field label='알람 이름'>
                    <TextInput
                        className={inputStyle}
                        value={form.memo}
                        onChangeText={(memo) => setForm((prev) => ({ ...prev, memo }))}
                        placeholder='예: 출근 전 영어 공부'
                        maxLength={30}
                        textAlignVertical='center'
                    />
                </Field>
                <Field label='시간'>
                    <TimeStepper
                        value={form.time}
                        onChange={(time) => setForm((prev) => ({ ...prev, time }))}
                    />
                </Field>
                <Field label='반복 (선택하지 않으면 한 번만 울립니다)'>
                    <View className='flex flex-row flex-wrap gap-2'>
                        {displayDayOrder.map((day) => (
                            <Chip
                                key={day}
                                label={dayLabels[day]}
                                selected={form.repeatDays.includes(day)}
                                onPress={() => toggleDay(day)}
                            />
                        ))}
                    </View>
                </Field>
                <Text className='text-foreground-secondary'>
                    {usesNativeAlarm()
                        ? '알람 권한을 허용해야 예약할 수 있습니다. 기기 설정에 따라 알람 표시가 제한될 수 있습니다.'
                        : '이 기기에서는 알림을 사용하므로 소리와 진동의 지속 재생을 보장하지 않습니다.'}
                </Text>
                <Field label='문제 주제'>
                    <TextInput
                        className={inputStyle}
                        value={form.studyPrompt}
                        onChangeText={(studyPrompt) => setForm((prev) => ({ ...prev, studyPrompt }))}
                        placeholder='예: 영어 단어, 한국사'
                        maxLength={50}
                        textAlignVertical='center'
                    />
                    {showError && studyPromptMissing && (
                        <Text className='text-danger'>문제 주제를 입력해 주세요.</Text>
                    )}
                </Field>
                <Field label='난이도'>
                    <View className='flex flex-row gap-2'>
                        {difficulties.map((difficulty) => (
                            <Chip
                                key={difficulty}
                                label={difficulty}
                                selected={form.difficulty === difficulty}
                                onPress={() => setForm((prev) => ({ ...prev, difficulty }))}
                            />
                        ))}
                    </View>
                </Field>
                <Field label='상위 난이도 문제 비율 (%)'>
                    <TextInput
                        className={inputStyle}
                        value={challengePercent}
                        onChangeText={setChallengePercent}
                        keyboardType='number-pad'
                        maxLength={3}
                        accessibilityLabel='상위 난이도 문제 비율'
                    />
                    <Text className='text-foreground-secondary'>0부터 100까지 입력해 주세요. 기본값은 0%입니다.</Text>
                    {showError && !challengeValid && <Text className='text-danger'>0부터 100 사이의 정수를 입력해 주세요.</Text>}
                </Field>
                {children}
            </ScrollView>
            <TouchableOpacity
                className='absolute bottom-4 left-0 right-0 bg-primary p-4 rounded-full items-center'
                onPress={submit}
            >
                <Check size={32} color={primaryForeground} />
            </TouchableOpacity>
        </View>
    );
}
