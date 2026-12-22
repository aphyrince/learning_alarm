import { router } from 'expo-router';
import { TouchableOpacity, View } from 'react-native';
import HorizonLine from '@/shared/HorizonLine';
import Text from '@/shared/Text';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import { difficultyLabel } from '../utils/difficulty';
import cn from '@/lib/utils/cn';
import type Question from '../types/Question';
import type QuestionAttempt from '../types/QuestionAttempt';

interface Props {
    question: Question;
    // 가장 최근 풀이. 없으면 아직 풀지 않은 문제이다.
    attempt?: QuestionAttempt;
}

function resultKey(attempt?: QuestionAttempt) {
    if (!attempt) return 'question.notAttempted';
    if (attempt.giveUp) return 'question.gaveUp';
    return attempt.isCorrect ? 'question.correct' : 'question.wrong';
}

export default function QuestionCard({ question, attempt }: Props) {
    const { t, locale } = useTranslation();
    return (
        <TouchableOpacity
            className='bg-surface p-4 gap-4 rounded-2xl'
            onPress={() => router.push({ pathname: '/quiz/[id]', params: { id: question.id } })}
        >
            <View className='flex flex-row items-center'>
                <View className='flex-1 gap-1'>
                    <Text className='text-foreground text-lg font-semibold'>
                        {question.topic}
                        <Text className='text-foreground-secondary'> · {difficultyLabel(question.difficulty, t)}</Text>
                    </Text>
                    <Text
                        className={cn(
                            'font-bold',
                            !attempt && 'text-foreground-secondary',
                            attempt?.isCorrect && 'text-success',
                            attempt && !attempt.isCorrect && 'text-danger',
                        )}
                    >
                        {t(resultKey(attempt))}
                    </Text>
                </View>
                <View className='mb-auto'>
                    <Text className='text-foreground-secondary'>
                        {question.createdAt.toLocaleDateString(locale)}
                    </Text>
                </View>
            </View>
            <HorizonLine />
            <Text className='text-foreground' numberOfLines={2}>
                {question.question}
            </Text>
        </TouchableOpacity>
    );
}
