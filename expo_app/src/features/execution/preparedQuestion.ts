import { settingsKeyOf } from '@/features/alarm/utils/preparation';
import {
    getPreparedQuestion,
    consumePreparedQuestion,
    toQuestion,
} from '@/features/question/preparedQuestions';
import { saveQuestion, type ExecutionOccurrence } from './occurrences';

async function findPrepared(occurrence: ExecutionOccurrence) {
    const prepared = await getPreparedQuestion(occurrence.userId, occurrence.alarmId);
    return prepared && prepared.settingsKey === settingsKeyOf(occurrence) ? prepared : undefined;
}

// 알람이 울릴 때의 설정으로 만든 문제가 기기에 있는지.
export async function hasPreparedQuestion(occurrence: ExecutionOccurrence): Promise<boolean> {
    return (await findPrepared(occurrence)) !== undefined;
}

// 기기에 저장해 둔 준비된 문제를 이번 발생 건에 붙인다. 서버에 묻지 않으므로 바로 문제를 낼 수 있다.
// 알람이 울릴 때의 설정으로 만든 문제가 없으면 null을 돌려주고, 그때는 서버에서 받아 온다.
export async function attachPreparedQuestion(
    occurrence: ExecutionOccurrence,
): Promise<ExecutionOccurrence | null> {
    if (occurrence.question || occurrence.state !== 'solving') return null;
    const prepared = await findPrepared(occurrence);
    if (!prepared) return null;
    const updated = await saveQuestion(
        occurrence.occurrenceId,
        toQuestion(prepared),
        prepared.preparationId,
    );
    // 발생 건에 옮겨 저장했으므로 같은 문제를 다음 알람에 다시 쓰지 않도록 지운다.
    await consumePreparedQuestion(occurrence.userId, occurrence.alarmId, prepared.preparationId);
    return updated;
}
