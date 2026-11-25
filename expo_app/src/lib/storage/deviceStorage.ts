import AsyncStorage from '@react-native-async-storage/async-storage';
import { createJSONStorage } from 'zustand/middleware';

// 기기에만 저장하는 zustand 상태(알람, 설정)에 쓰는 공용 저장소.
export const deviceStorage = createJSONStorage(() => AsyncStorage);
