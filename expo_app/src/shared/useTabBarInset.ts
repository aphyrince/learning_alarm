import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// 탭 바 높이(시스템 하단 여백 제외). iOS 탭 바와 Android Material 하단 내비게이션 기준.
const TAB_BAR_HEIGHT = Platform.select({ ios: 56, android: 80, default: 64 });

// 탭 바가 콘텐츠 위에 겹쳐 떠 있으므로, 스크롤 목록 끝이 탭 바에 가리지 않도록 줄 하단 여백.
export function useTabBarInset(extra = 16) {
    const { bottom } = useSafeAreaInsets();
    return bottom + TAB_BAR_HEIGHT + extra;
}
