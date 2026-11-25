import { create } from 'zustand';
import type Question from '@/features/question/types/Question';

// 알람을 껐을 때 차감하는 코인. 이 금액보다 잔액이 적으면 문제를 내지 않는다.
export const PENALTY_COINS = 100;

export type ExecutionResult = 'correct' | 'wrong' | 'giveup';

export interface ExecutionOutcome {
    alarmId: string;
    question: Question;
    result: ExecutionResult;
    submittedAnswer: string | null;
    solveTime: number; // 초
    deducted: number; // 실제로 차감된 코인
}

interface ExecutionState {
    outcome: ExecutionOutcome | null;
    setOutcome: (outcome: ExecutionOutcome) => void;
    clear: () => void;
}

// solving에서 completed로 결과를 넘기는 메모리 전용 저장소. 정답이 들어 있으므로 기기에 저장하지 않는다.
export const useExecutionStore = create<ExecutionState>((set) => ({
    outcome: null,
    setOutcome: (outcome) => set({ outcome }),
    clear: () => set({ outcome: null }),
}));
