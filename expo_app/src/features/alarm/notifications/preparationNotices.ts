// 같은 준비 완료를 로컬 알림과 서버 푸시로 두 번 보여주지 않는다. 먼저 차지한 쪽만 true를 받는다.
const notified = new Set<string>();

export function claimPreparationNotice(preparationId: string) {
    if (notified.has(preparationId)) return false;
    notified.add(preparationId);
    return true;
}
