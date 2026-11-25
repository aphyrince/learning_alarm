import { useEffect } from 'react';
import { BackHandler } from 'react-native';
import { useNavigation } from 'expo-router';

// 알람 진행 중에는 뒤로가기(제스처, Android 백 버튼)로 화면을 벗어나지 못하게 한다.
export function usePreventBack() {
    const navigation = useNavigation();

    useEffect(() => {
        navigation.setOptions({ gestureEnabled: false });
        const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
        return () => subscription.remove();
    }, [navigation]);
}
