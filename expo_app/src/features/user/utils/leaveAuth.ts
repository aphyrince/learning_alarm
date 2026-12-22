import { router } from 'expo-router';

// 로그인·가입을 마치면 쌓인 인증 화면을 모두 닫고 원래 보던 탭으로 돌아간다.
// 한 단계만 뒤로 가면 회원가입을 거쳐 온 경우 이전 로그인 화면이 다시 나타난다.
export function leaveAuth() {
    if (router.canDismiss()) router.dismissAll();
    else router.replace('/');
}
