import { useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import {
    CUSTOM_DIFFICULTY,
    DEFAULT_DIFFICULTY,
    difficulties,
    difficultyLabel,
} from '@/features/question/utils/difficulty';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import cn from '@/lib/utils/cn';
import Dropdown from '@/shared/Dropdown';
import Field from '@/shared/Field';
import PressableScale from '@/shared/PressableScale';
import Reveal from '@/shared/Reveal';
import type { AlarmInput } from '../hooks/useAlarmStore';
import type { PrepareTiming } from '../types/Alarm';
import {
    DEFAULT_PREPARE_HOURS,
    MAX_PREPARE_HOURS,
    MIN_PREPARE_HOURS,
    prepareHoursOf,
    prepareTimingOf,
} from '../utils/preparation';
import { defaultSoundSettings, soundSettingsOf } from '../utils/sound';
import { displayDayOrder } from '../utils/time';
import SoundFields from './SoundFields';
import TimePicker from './TimePicker';
import Text from '@/shared/Text';

// 'before_alarm'은 저장된 알람에서만 지원하고 새로 고를 수는 없다.
const prepareTimings: PrepareTiming[] = ['after_solve', 'none'];

export const defaultAlarmInput: AlarmInput = {
    time: '07:00',
    repeatDays: [],
    isEnabled: true,
    memo: '',
    studyPrompt: '',
    difficulty: DEFAULT_DIFFICULTY,
    challengePercent: 0,
    ...defaultSoundSettings,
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
        <Pressable
            className={cn(
                'px-4 py-2 rounded-full border',
                selected ? 'bg-primary border-primary' : 'border-border',
            )}
            accessibilityRole='checkbox'
            accessibilityState={{ checked: selected }}
            onPress={onPress}
        >
            <Text className={selected ? 'text-primary-foreground font-bold' : 'text-foreground'}>
                {label}
            </Text>
        </Pressable>
    );
}

const inputStyle =
    'w-full py-2 text-xl text-foreground border-b border-border focus:border-primary';

// 알람 추가·수정 화면이 함께 쓰는 입력 폼.
export default function AlarmForm({ initial = defaultAlarmInput, onSubmit, children }: Props) {
    const { t } = useTranslation();
    const primaryForeground = useUnstableNativeVariable('--color-primary-foreground');
    const [form, setForm] = useState(initial);
    // const [challengePercent, setChallengePercent] = useState(String(initial.challengePercent ?? 0));
    const [prepareHours, setPrepareHours] = useState(String(prepareHoursOf(initial)));
    const [showError, setShowError] = useState(false);
    const studyPromptMissing = form.studyPrompt.trim() === '';
    // const challengeValid = /^\d{1,3}$/.test(challengePercent) && Number(challengePercent) <= 100;
    const prepareTiming = prepareTimingOf(form);
    const usesCustomDifficulty = form.difficulty === CUSTOM_DIFFICULTY;
    const customDifficultyMissing =
        usesCustomDifficulty && (form.customDifficulty ?? '').trim() === '';
    const sound = soundSettingsOf(form);
    const silent = sound.soundVolume === 0 && sound.vibrationStrength === 0;
    const prepareHoursValid =
        prepareTiming !== 'before_alarm' ||
        (/^\d{1,2}$/.test(prepareHours) &&
            Number(prepareHours) >= MIN_PREPARE_HOURS &&
            Number(prepareHours) <= MAX_PREPARE_HOURS);

    const change = (changes: Partial<AlarmInput>) => setForm((prev) => ({ ...prev, ...changes }));

    const toggleDay = (day: number) =>
        setForm((prev) => ({
            ...prev,
            repeatDays: prev.repeatDays.includes(day)
                ? prev.repeatDays.filter((value) => value !== day)
                : [...prev.repeatDays, day].sort(),
        }));

    const submit = () => {
        if (
            studyPromptMissing ||
            // !challengeValid ||
            !prepareHoursValid ||
            customDifficultyMissing ||
            silent
        ) {
            setShowError(true);
            return;
        }
        const { customDifficulty, ...rest } = form;
        onSubmit({
            ...rest,
            memo: form.memo?.trim(),
            studyPrompt: form.studyPrompt.trim(),
            ...(usesCustomDifficulty ? { customDifficulty: customDifficulty?.trim() } : {}),
            challengePercent: 0,
            prepareTiming,
            prepareHoursBefore:
                prepareTiming === 'before_alarm' ? Number(prepareHours) : prepareHoursOf(form),
        });
    };

    // 목록에 없는 준비 시점이 저장된 알람도 현재 값을 보여 준다.
    const timingOptions = prepareTimings.includes(prepareTiming)
        ? prepareTimings
        : [prepareTiming, ...prepareTimings];

    return (
        <View className='flex-1'>
            <ScrollView
                contentContainerClassName='gap-6 pb-32'
                keyboardShouldPersistTaps='handled'
                showsVerticalScrollIndicator={false}
            >
                <Field label={t('form.name')}>
                    <TextInput
                        className={inputStyle}
                        value={form.memo}
                        onChangeText={(memo) => change({ memo })}
                        placeholder={t('form.namePlaceholder')}
                        maxLength={30}
                        textAlignVertical='center'
                    />
                </Field>
                <Field label={t('form.time')}>
                    <TimePicker value={form.time} onChange={(time) => change({ time })} />
                </Field>
                <Field label={t('form.repeat')}>
                    <View className='flex flex-row flex-wrap gap-2'>
                        {displayDayOrder.map((day) => (
                            <Chip
                                key={day}
                                label={t(`day.${day}`)}
                                selected={form.repeatDays.includes(day)}
                                onPress={() => toggleDay(day)}
                            />
                        ))}
                    </View>
                </Field>
                <Field label={t('form.soundAndVibration')}>
                    <SoundFields value={sound} onChange={change} />
                    <Reveal visible={showError && silent}>
                        <Text className='text-danger'>{t('form.silent')}</Text>
                    </Reveal>
                </Field>
                <Field label={t('form.topic')}>
                    <TextInput
                        className={inputStyle}
                        value={form.studyPrompt}
                        onChangeText={(studyPrompt) => change({ studyPrompt })}
                        placeholder={t('form.topicPlaceholder')}
                        maxLength={50}
                        textAlignVertical='center'
                    />
                    <Reveal visible={showError && studyPromptMissing}>
                        <Text className='text-danger'>{t('form.topicMissing')}</Text>
                    </Reveal>
                </Field>
                <View className='gap-2'>
                    <Dropdown
                        label={t('form.difficulty')}
                        value={form.difficulty}
                        options={difficulties.map((value) => ({
                            value,
                            label: difficultyLabel(value, t),
                        }))}
                        onChange={(difficulty) => change({ difficulty })}
                    />
                    <Reveal visible={usesCustomDifficulty}>
                        <View className='gap-2'>
                            <TextInput
                                className={inputStyle}
                                value={form.customDifficulty ?? ''}
                                onChangeText={(customDifficulty) => change({ customDifficulty })}
                                placeholder={t('form.customDifficultyPlaceholder')}
                                maxLength={200}
                                multiline
                                textAlignVertical='top'
                                accessibilityLabel={t('form.customDifficulty')}
                            />
                            <Text className='text-foreground-secondary'>
                                {t('form.customDifficultyHint')}
                            </Text>
                            {showError && customDifficultyMissing && (
                                <Text className='text-danger'>
                                    {t('form.customDifficultyMissing')}
                                </Text>
                            )}
                        </View>
                    </Reveal>
                </View>
                {/* <Field label={t('form.challenge')}>
                    <TextInput
                        className={inputStyle}
                        value={challengePercent}
                        onChangeText={setChallengePercent}
                        keyboardType='number-pad'
                        maxLength={3}
                        accessibilityLabel={t('form.challenge')}
                    />
                    <Text className='text-foreground-secondary'>{t('form.challengeHint')}</Text>
                    <Reveal visible={showError && !challengeValid}>
                        <Text className='text-danger'>{t('form.challengeInvalid')}</Text>
                    </Reveal>
                </Field> */}
                <View className='gap-2'>
                    <Dropdown
                        label={t('form.prepareTiming')}
                        value={prepareTiming}
                        options={timingOptions.map((value) => ({
                            value,
                            label: t(`prepare.${value}`),
                        }))}
                        onChange={(value) => change({ prepareTiming: value })}
                    />
                    <Reveal visible={prepareTiming === 'before_alarm'}>
                        <View className='flex flex-row items-center gap-2'>
                            <TextInput
                                className='w-20 py-2 text-xl text-foreground border-b border-border focus:border-primary'
                                value={prepareHours}
                                onChangeText={setPrepareHours}
                                keyboardType='number-pad'
                                maxLength={2}
                                accessibilityLabel={t('form.prepareHours')}
                            />
                            <Text className='text-foreground'>{t('form.prepareHours')}</Text>
                        </View>
                    </Reveal>
                    <Text className='text-foreground-secondary'>
                        {t(`prepare.${prepareTiming}.description`)}
                    </Text>
                    <Text className='text-foreground-secondary'>{t('form.prepareCost')}</Text>
                    <Reveal visible={showError && !prepareHoursValid}>
                        <Text className='text-danger'>
                            {t('form.prepareHoursInvalid', {
                                min: MIN_PREPARE_HOURS,
                                max: MAX_PREPARE_HOURS,
                            })}
                        </Text>
                    </Reveal>
                </View>
                {children}
            </ScrollView>
            <View className='absolute bottom-8 left-0 right-0'>
                <PressableScale
                    className='bg-primary p-4 rounded-full items-center'
                    accessibilityLabel={t('alarm.save')}
                    onPress={submit}
                >
                    <Check size={32} color={primaryForeground} />
                </PressableScale>
            </View>
        </View>
    );
}
