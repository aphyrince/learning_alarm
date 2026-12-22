import { alarmKeys } from '@/features/alarm/queries/alarm.keys';
import { coinKeys } from '@/features/coin/queries/coin.keys';
import { attemptKeys, questionKeys } from '@/features/question/queries/question.keys';
import { userKeys } from '@/features/user/queries/user.keys';
import { inboxKeys } from '@/features/inbox/queries/inbox.keys';

// 개인 정보가 담긴 쿼리의 루트 키. 암호화되지 않은 AsyncStorage에 저장하지 않고,
// 로그아웃할 때 메모리 캐시에서도 지운다.
export const sensitiveQueryKeys = [
    userKeys.all,
    coinKeys.all,
    alarmKeys.all,
    attemptKeys.all,
    questionKeys.all,
    inboxKeys.all,
] as const;

export const isSensitiveKey = (key: readonly unknown[] | undefined) =>
    sensitiveQueryKeys.some((root) => root[0] === key?.[0]);
