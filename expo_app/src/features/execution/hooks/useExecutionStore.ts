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

// 결과 화면에 전달하는 메모리 상태. 발생 건 결과의 영속 저장은 occurrences에서 관리한다.
export const useExecutionStore = create<ExecutionState>((set) => ({
    outcome: null,
    setOutcome: (outcome) => set({ outcome }),
    clear: () => set({ outcome: null }),
}));
