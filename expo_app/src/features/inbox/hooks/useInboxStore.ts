import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { deviceStorage } from '@/lib/storage/deviceStorage';

interface InboxState {
    // 사용자별로 알림함을 마지막으로 연 시각. 이후에 생긴 알림을 읽지 않은 것으로 본다.
    lastReadAtByUser: Record<string, number>;
    markRead: (userId: string, at?: number) => void;
}

export const useInboxStore = create<InboxState>()(
    persist(
        (set) => ({
            lastReadAtByUser: {},
            markRead: (userId, at = Date.now()) =>
                set((state) => ({
                    lastReadAtByUser: { ...state.lastReadAtByUser, [userId]: at },
                })),
        }),
        { name: 'LEARNING_ALARM_INBOX', version: 1, storage: deviceStorage },
    ),
);
