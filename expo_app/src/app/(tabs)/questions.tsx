import { View, FlatList, TouchableOpacity } from 'react-native';
import QuestionCard from '@/features/question/components/QuestionCard';
import PageLayout from '@/shared/PageLayout';
import { Menu } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';

export default function QuestionsScreen() {
    const foreground = useUnstableNativeVariable('--color-foreground');
    return (
        <PageLayout>
            <FlatList
                data={[1, 2, 3, 4, 5, 6, 7, 8]}
                renderItem={() => <QuestionCard />}
                contentContainerStyle={{ gap: 16 }}
                ListHeaderComponent={
                    <View className='p-4'>
                        <TouchableOpacity className='justify-center ml-auto'>
                            <Menu size={20} color={foreground} />
                        </TouchableOpacity>
                    </View>
                }
            />
        </PageLayout>
    );
}
