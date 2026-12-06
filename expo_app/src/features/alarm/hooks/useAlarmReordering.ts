import { create } from 'zustand';

interface ReorderingState {
    reordering: boolean;
    toggleReordering: () => void;
}

const useAlarmReordering = create<ReorderingState>()((set) => ({
    reordering: false,
    toggleReordering: () => {
        set((prev) => ({ reordering: !prev.reordering }));
    },
}));

export default useAlarmReordering;
