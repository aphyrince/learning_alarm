import { useState } from 'react';
import { Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { getAlarmModule, usesNativeAlarm } from '../../../../modules/alarm-module/src';
import { Check, Volume2 } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import cn from '@/lib/utils/cn';
import type { AlarmInput } from '../hooks/useAlarmStore';
import type { AlarmSoundType, PrepareTiming } from '../types/Alarm';
import { dayLabels, displayDayOrder } from '../utils/time';
import {
    DEFAULT_PREPARE_HOURS,
    MAX_PREPARE_HOURS,
    MIN_PREPARE_HOURS,
    prepareHoursOf,
    prepareTimingOf,
} from '../utils/preparation';
import WheelTimePicker from './WheelTimePicker';
import LevelSlider from './LevelSlider';

const difficulties = ['쉬움', '보통', '어려움', '커스텀'];

const soundTypes: { value: AlarmSoundType; label: string }[] = [
    { value: 'alarm', label: '알람음' },
    { value: 'notification', label: '알림음' },
    { value: 'ringtone', label: '벨소리' },
];

const prepareTimings: { value: PrepareTiming; label: string }[] = [
    { value: 'after_solve', label: '문제 푼 직후' },
    // { value: 'before_alarm', label: '알람 몇 시간 전' },
    { value: 'none', label: '자동 준비 안 함' },
];

const prepareDescriptions: Record<PrepareTiming, string> = {
    after_solve: '알람을 만들거나 켤 때, 그리고 준비된 문제를 푼 직후에 다음 문제를 준비합니다.',
    before_alarm:
        '앱이 켜져 있을 때 정한 시각이 되면 문제를 준비합니다. 앱이 꺼져 있었다면 울린 알람을 해제할 때 준비합니다.',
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
    soundType: 'alarm',
    soundVolume: 100,
    vibrationStrength: 100,
    prepareTiming: 'after_solve',
    prepareHoursBefore: DEFAULT_PREPARE_HOURS,
};

interface Props {
    initial?: AlarmInput;
    onSubmit: (input: AlarmInput) => void;
    children?: React.ReactNode;
}

function Chip({
    label,
    selected,
    onPress,
}: {
    label: string;
    selected: boolean;
    onPress: () => void;
}) {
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

const inputStyle =
    'w-full py-2 text-xl text-foreground border-b border-border focus:border-primary';

// 알람 추가·수정 화면이 함께 쓰는 입력 폼.
export default function AlarmForm({ initial = defaultAlarmInput, onSubmit, children }: Props) {
    const primaryForeground = useUnstableNativeVariable('--color-primary-foreground');
    const foreground = useUnstableNativeVariable('--color-foreground');
    const [form, setForm] = useState(initial);
    const [challengePercent, setChallengePercent] = useState(String(initial.challengePercent ?? 0));
    const [prepareHours, setPrepareHours] = useState(String(prepareHoursOf(initial)));
    const [showError, setShowError] = useState(false);
    const [previewError, setPreviewError] = useState<string | null>(null);
    const studyPromptMissing = form.studyPrompt.trim() === '';
    const challengeValid = /^\d{1,3}$/.test(challengePercent) && Number(challengePercent) <= 100;
    const prepareTiming = prepareTimingOf(form);
    const customDifficultyMissing = form.difficulty === '커스텀' && (form.customDifficulty ?? '').trim() === '';
    const supportsSoundSettings =
        (Platform.OS === 'android' || Platform.OS === 'ios') && usesNativeAlarm();
    const soundVolume = form.soundVolume ?? 100;
    const vibrationStrength = form.vibrationStrength ?? 100;
    const vibrationEnabled = vibrationStrength > 0;
    const silent =
        Platform.OS === 'android' &&
        supportsSoundSettings &&
        soundVolume === 0 &&
        vibrationStrength === 0;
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
        if (studyPromptMissing || !challengeValid || !prepareHoursValid || customDifficultyMissing || silent) {
            setShowError(true);
            return;
        }
        const { customDifficulty, ...rest } = form;
        onSubmit({
            ...rest,
            memo: form.memo?.trim(),
            studyPrompt: form.studyPrompt.trim(),
            ...(form.difficulty === '커스텀' ? { customDifficulty: customDifficulty?.trim() } : {}),
            challengePercent: Number(challengePercent),
            prepareTiming,
            prepareHoursBefore:
                prepareTiming === 'before_alarm' ? Number(prepareHours) : prepareHoursOf(form),
        });
    };

    const previewSound = async () => {
        setPreviewError(null);
        try {
            await getAlarmModule().previewSound(form.soundType ?? 'alarm', soundVolume);
        } catch (error) {
            setPreviewError(
                error instanceof Error ? error.message : '소리를 미리 들을 수 없습니다.',
            );
        }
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
                    <WheelTimePicker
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
                <Field label='알람음과 진동'>
                    {supportsSoundSettings ? (
                        <View className='gap-4'>
                            <View className='flex flex-row flex-wrap gap-2'>
                                {soundTypes.map(({ value, label }) => (
                                    <Chip
                                        key={value}
                                        label={label}
                                        selected={(form.soundType ?? 'alarm') === value}
                                        onPress={() => setForm((prev) => ({ ...prev, soundType: value }))}
                                    />
                                ))}
                            </View>
                            <TouchableOpacity
                                className='self-start flex flex-row items-center gap-2 rounded-full bg-surface px-4 py-2'
                                onPress={() => void previewSound()}
                                accessibilityRole='button'
                                accessibilityLabel='알람 소리 미리듣기'
                                accessibilityHint='현재 선택한 소리를 설정된 볼륨으로 미리 재생합니다.'
                            >
                                <Volume2 size={18} color={foreground} />
                                <Text className='text-foreground'>미리듣기 (4초)</Text>
                            </TouchableOpacity>
                            {previewError && (
                                <Text className='text-danger'>
                                    미리듣기에 실패했습니다: {previewError}
                                </Text>
                            )}
                            <LevelSlider
                                label='소리 크기'
                                value={soundVolume}
                                onChange={(value) => setForm((prev) => ({ ...prev, soundVolume: value }))}
                            />
                            {Platform.OS === 'android' ? (
                                <>
                                    <Field label='진동 여부'>
                                        <View className='flex flex-row gap-2'>
                                            <Chip
                                                label='켬'
                                                selected={vibrationEnabled}
                                                onPress={() =>
                                                    setForm((prev) => ({
                                                        ...prev,
                                                        vibrationStrength: prev.vibrationStrength
                                                            ? prev.vibrationStrength
                                                            : 100,
                                                    }))
                                                }
                                            />
                                            <Chip
                                                label='끔'
                                                selected={!vibrationEnabled}
                                                onPress={() =>
                                                    setForm((prev) => ({
                                                        ...prev,
                                                        vibrationStrength: 0,
                                                    }))
                                                }
                                            />
                                        </View>
                                    </Field>
                                    {vibrationEnabled && (
                                        <LevelSlider
                                            label='진동 세기'
                                            value={vibrationStrength}
                                            onChange={(value) =>
                                                setForm((prev) => ({
                                                    ...prev,
                                                    vibrationStrength: value,
                                                }))
                                            }
                                        />
                                    )}
                                </>
                            ) : (
                                <Text className='text-foreground-secondary'>
                                    진동은 iOS와 기기 설정이 제어하므로 알람마다 켜거나 끌 수 없습니다.
                                </Text>
                            )}
                            <Text className='text-foreground-secondary'>
                                {Platform.OS === 'ios'
                                    ? '알람 소리와 볼륨은 이 알람에만 적용됩니다. 볼륨은 음원 크기 비율이며 실제 음량은 기기의 시스템 음량에도 영향을 받습니다.'
                                    : '소리 크기는 기기의 알람 볼륨에 대한 비율이며, 0%면 진동만 울립니다. 진동 세기를 조절할 수 없는 기기에서는 기본 세기로 진동합니다.'}
                            </Text>
                            {showError && silent && (
                                <Text className='text-danger'>
                                    소리와 진동이 모두 꺼지면 알람을 알 수 없어요. 하나는 켜 주세요.
                                </Text>
                            )}
                        </View>
                    ) : (
                        <Text className='text-foreground-secondary'>
                            {Platform.OS === 'ios'
                                ? 'iOS 26 이상에서 알람별 소리 설정을 사용할 수 있습니다. 진동은 iOS가 제어하며 알람별 설정은 지원되지 않습니다.'
                                : '이 환경에서는 알람음과 진동을 설정할 수 없습니다.'}
                        </Text>
                    )}
                </Field>
                <Field label='문제 주제'>
                    <TextInput
                        className={inputStyle}
                        value={form.studyPrompt}
                        onChangeText={(studyPrompt) =>
                            setForm((prev) => ({ ...prev, studyPrompt }))
                        }
                        placeholder='예: 영어 단어, 한국사'
                        maxLength={50}
                        textAlignVertical='center'
                    />
                    {showError && studyPromptMissing && (
                        <Text className='text-danger'>문제 주제를 입력해 주세요.</Text>
                    )}
                </Field>
                <Field label='난이도'>
                    <View className='flex flex-row flex-wrap gap-2'>
                        {difficulties.map((difficulty) => (
                            <Chip
                                key={difficulty}
                                label={difficulty}
                                selected={form.difficulty === difficulty}
                                onPress={() => setForm((prev) => ({ ...prev, difficulty }))}
                            />
                        ))}
                    </View>
                    {form.difficulty === '커스텀' && (
                        <View className='gap-2'>
                            <TextInput
                                className={inputStyle}
                                value={form.customDifficulty ?? ''}
                                onChangeText={(customDifficulty) =>
                                    setForm((prev) => ({ ...prev, customDifficulty }))
                                }
                                placeholder='예: 대학교 1학년 미적분 수준, 개념 응용 위주'
                                maxLength={200}
                                multiline
                                textAlignVertical='top'
                                accessibilityLabel='커스텀 난이도 설명'
                            />
                            <Text className='text-foreground-secondary'>
                                원하는 난이도를 자유롭게 적어 주세요. 이 설명에 맞춰 문제를 만듭니다.
                            </Text>
                            {showError && customDifficultyMissing && (
                                <Text className='text-danger'>커스텀 난이도를 입력해 주세요.</Text>
                            )}
                        </View>
                    )}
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
                    <Text className='text-foreground-secondary'>
                        0부터 100까지 입력해 주세요. 기본값은 0%입니다.
                    </Text>
                    {showError && !challengeValid && (
                        <Text className='text-danger'>0부터 100 사이의 정수를 입력해 주세요.</Text>
                    )}
                </Field>
                <Field label='문제 준비 시점'>
                    <View className='flex flex-row flex-wrap gap-2'>
                        {prepareTimings.map(({ value, label }) => (
                            <Chip
                                key={value}
                                label={label}
                                selected={prepareTiming === value}
                                onPress={() =>
                                    setForm((prev) => ({ ...prev, prepareTiming: value }))
                                }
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
                    <Text className='text-foreground-secondary'>
                        {prepareDescriptions[prepareTiming]}
                    </Text>
                    <Text className='text-foreground-secondary'>
                        문제를 준비할 때 문제 준비 비용과 오답·패스 페널티 코인이 먼저 차감되고,
                        정답을 맞히면 페널티 코인은 돌려받습니다.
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
