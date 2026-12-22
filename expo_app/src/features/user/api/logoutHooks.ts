// 로그아웃 요청 전에 세션 토큰이 필요한 정리 작업. 실패해도 로그아웃은 계속한다.
type BeforeLogout = (sessionToken: string) => Promise<void>;
const tasks = new Set<BeforeLogout>();

export function onBeforeLogout(task: BeforeLogout) {
    tasks.add(task);
    return () => tasks.delete(task);
}

export async function runBeforeLogout(sessionToken: string) {
    for (const task of tasks) {
        try {
            await task(sessionToken);
        } catch (error) {
            console.error(error);
        }
    }
}
