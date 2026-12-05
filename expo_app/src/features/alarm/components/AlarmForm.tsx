import { useState } from 'react';
import { ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { usesNativeAlarm } from '../../../../modules/alarm-module/src';
import { Check } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import cn from '@/lib/utils/cn';
import type { AlarmInput } from '../hooks/useAlarmStore';
import type { PrepareTiming } from '../types/Alarm';
import { dayLabels, displayDayOrder } from '../utils/time';
import { DEFAULT_PREPARE_HOURS, MAX_PREPARE_HOURS, MIN_PREPARE_HOURS, prepareHoursOf, prepareTimingOf } from '../utils/preparation';
import TimeStepper from './TimeStepper';

const difficulties = ['쉬움', '보통', '어려움'];

const prepareTimings: { value: PrepareTiming; label: string }[] = [
    { value: 'after_solve', label: '문제 푼 직후' },
    { value: 'before_alarm', label: '알람 몇 시간 전' },
    { value: 'none', label: '자동 준비 안 함' },
];

const prepareDescriptions: Record<PrepareTiming, string> = {
    after_solve: '알람을 만들거나 켤 때, 그리고 준비된 문제를 푼 직후에 다음 문제를 준비합니다.',
    before_alarm: '앱이 켜져 있을 때 정한 시각이 되면 문제를 준비합니다. 앱이 꺼져 있었다면 울린 알람을 해제할 때 준비합니다.',
    none: '울린 알람을 해제할 때 문제를 준비합니다. 그때 코인이 부족하면 문제를 풀지 못하고 홈으로 이동합니다.',
};

export const defaultAlarmInput: AlarmInput = {
    time: '07:00',
    repeatDays: [],
    isEnabled: true,
    memo: '',
    studyPrompt: '',
    difficulty: '보통',
    challengePercent: 0,
    prepareTiming: 'after_solve',
    prepareHoursBefore: DEFAULT_PREPARE_HOURS,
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
    const [prepareHours, setPrepareHours] = useState(String(prepareHoursOf(initial)));
    const [showError, setShowError] = useState(false);
    const studyPromptMissing = form.studyPrompt.trim() === '';
    const challengeValid = /^\d{1,3}$/.test(challengePercent) && Number(challengePercent) <= 100;
    const prepareTiming = prepareTimingOf(form);
    const prepareHoursValid =
        prepareTiming !== 'before_alarm' ||
        (/^\d{1,2}$/.test(prepareHours) &&
            Number(prepareHours) >= MIN_PREPARE_HOURS &&
            Number(prepareHours) <= MAX_PREPARE_HOURS);

    const toggleDay = (day: number) =>
        setForm((prev) => ({
            ...prev,
            repeatDays: prev.repeatDays.includes(day)
                ? prev.repeatDays.filter((value) => value !== day)
                : [...prev.repeatDays, day].sort(),
        }));

    const submit = () => {
        if (studyPromptMissing || !challengeValid || !prepareHoursValid) {
            setShowError(true);
            return;
        }
        onSubmit({
            ...form,
            memo: form.memo?.trim(),
            studyPrompt: form.studyPrompt.trim(),
            challengePercent: Number(challengePercent),
            prepareTiming,
            prepareHoursBefore: prepareTiming === 'before_alarm' ? Number(prepareHours) : prepareHoursOf(form),
        });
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
                <Field label='문제 준비 시점'>
                    <View className='flex flex-row flex-wrap gap-2'>
                        {prepareTimings.map(({ value, label }) => (
                            <Chip
                                key={value}
                                label={label}
                                selected={prepareTiming === value}
                                onPress={() => setForm((prev) => ({ ...prev, prepareTiming: value }))}
                            />
                        ))}
                    </View>
                    {prepareTiming === 'before_alarm' && (
                        <View className='flex flex-row items-center gap-2'>
                            <TextInput
                                className='w-20 py-2 text-xl text-foreground border-b border-border focus:border-primary'
                                value={prepareHours}
                                onChangeText={setPrepareHours}
                                keyboardType='number-pad'
                                maxLength={2}
                                accessibilityLabel='문제 준비 시간 (시간 전)'
                            />
                            <Text className='text-foreground'>시간 전에 준비</Text>
                        </View>
                    )}
                    <Text className='text-foreground-secondary'>{prepareDescriptions[prepareTiming]}</Text>
                    <Text className='text-foreground-secondary'>
                        문제를 준비할 때 문제 준비 비용과 오답·패스 페널티 코인이 먼저 차감되고, 정답을 맞히면 페널티 코인은 돌려받습니다.
                    </Text>
                    {showError && !prepareHoursValid && (
                        <Text className='text-danger'>
                            {MIN_PREPARE_HOURS}부터 {MAX_PREPARE_HOURS}까지의 정수를 입력해 주세요.
                        </Text>
                    )}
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
