import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../plugins/connectDB.js';
import { AlarmHistory } from '../schemas/alarmHistory.js';
import { CoinAccount } from '../schemas/coinAccount.js';
import { CoinTransaction } from '../schemas/coinTransaction.js';
import { Notice } from '../schemas/notice.js';
import { Password } from '../schemas/password.js';
import { Payment } from '../schemas/payment.js';
import { Question } from '../schemas/question.js';
import { QuestionAttempt } from '../schemas/questionAttempt.js';
import { User } from '../schemas/user.js';
import { hashPassword } from '../utils/password.js';

// 모바일 앱 개발용 더미 데이터. 고정 ID로 upsert하므로 여러 번 실행해도 중복되지 않는다.
// 로그인 계정: name "demo" 또는 "tester" / password "demo-password1"
const DEMO_PASSWORD = 'demo-password1';

// 고정 ObjectId 생성 (종류 번호 + 순번).
const oid = (kind: number, n: number) =>
    new mongoose.Types.ObjectId(
        `${kind.toString(16).padStart(2, '0')}${n.toString(16).padStart(22, '0')}`,
    );
const U = (n: number) => oid(1, n);
const Q = (n: number) => oid(2, n);

const now = Date.now();
const ago = (days: number, hour = 7, minute = 0) => {
    const d = new Date(now - days * 86400000);
    d.setHours(hour, minute, 0, 0);
    return d;
};

const users = [
    { _id: U(1), name: 'demo', email: 'demo@example.com', createdAt: ago(30) },
    { _id: U(2), name: 'tester', email: 'tester@example.com', createdAt: ago(20) },
];

const questionData: [string, string, string, string[], string, string, string][] = [
    ['영어', '영단어', "'ubiquitous'의 뜻은?", ['어디에나 있는', '희귀한', '위험한', '오래된'], '어디에나 있는', 'ubiquitous는 "어디에나 존재하는"이라는 뜻입니다.', '쉬움'],
    ['영어', '영단어', "'ephemeral'의 뜻은?", ['영원한', '덧없는', '거대한', '투명한'], '덧없는', 'ephemeral은 짧게 지속되는 것을 뜻합니다.', '보통'],
    ['영어', '문법', '빈칸에 알맞은 것은? She ___ to school every day.', ['go', 'goes', 'going', 'gone'], 'goes', '3인칭 단수 현재형에는 -es가 붙습니다.', '쉬움'],
    ['수학', '연산', '12 × 8 = ?', ['86', '92', '96', '108'], '96', '12 × 8 = 96입니다.', '쉬움'],
    ['수학', '대수', 'x² - 9 = 0의 양의 해는?', ['1', '3', '9', '27'], '3', 'x² = 9 이므로 x = ±3, 양의 해는 3입니다.', '보통'],
    ['과학', '물리', '빛의 속도에 가장 가까운 값은?', ['3×10⁵ km/s', '3×10³ km/s', '3×10⁸ km/s', '3×10² km/s'], '3×10⁵ km/s', '빛의 속도는 약 30만 km/s입니다.', '보통'],
    ['역사', '한국사', '훈민정음을 창제한 왕은?', ['태조', '세종', '정조', '영조'], '세종', '세종대왕이 1443년에 창제했습니다.', '쉬움'],
    ['상식', '지리', '대한민국의 수도는?', ['부산', '인천', '서울', '대전'], '서울', '대한민국의 수도는 서울입니다.', '쉬움'],
    ['컴퓨터', '자료구조', 'LIFO 방식으로 동작하는 자료구조는?', ['큐', '스택', '트리', '그래프'], '스택', '스택은 마지막에 넣은 것을 먼저 꺼냅니다.', '어려움'],
    ['컴퓨터', '알고리즘', '이진 탐색의 시간 복잡도는?', ['O(n)', 'O(log n)', 'O(n log n)', 'O(1)'], 'O(log n)', '탐색 범위를 매번 절반으로 줄입니다.', '어려움'],
];
const questions = questionData.map(([topic, prompt, question, selections, answer, explanation, difficulty], i) => ({
    _id: Q(i + 1), topic, prompt, question, selections, answer, explanation, difficulty, createdAt: ago(25 - i),
}));

const notices = [
    { _id: oid(3, 1), title: '학습 알람 서비스 오픈 안내', content: '학습 알람을 이용해 주셔서 감사합니다. 알람이 울리면 문제를 풀어 해제하세요.', isPinned: true, createdAt: ago(28) },
    { _id: oid(3, 2), title: '새로운 문제가 추가되었습니다', content: '영어, 수학, 컴퓨터 분야의 문제가 새로 추가되었습니다.', isPinned: false, createdAt: ago(7) },
    { _id: oid(3, 3), title: '점검 안내', content: '안정적인 서비스를 위해 새벽 시간에 짧은 점검이 있을 수 있습니다.', isPinned: false, createdAt: ago(2) },
];

// demo 사용자가 최근 일주일 동안 알람마다 문제를 푼 기록.
const demoAttempts = [
    { q: 1, wrong: false, day: 7, seconds: 12, result: '정답' },
    { q: 4, wrong: true, day: 6, seconds: 25, result: '코인사용' },
    { q: 3, wrong: false, day: 5, seconds: 9, result: '정답' },
    { q: 7, wrong: false, day: 4, seconds: 6, result: '정답' },
    { q: 5, wrong: true, day: 3, seconds: 41, result: '기타종료' },
    { q: 9, wrong: false, day: 2, seconds: 33, result: '정답' },
    { q: 2, wrong: false, day: 1, seconds: 18, result: '정답' },
];
const wrongAnswer = (qIndex: number) => {
    const q = questions[qIndex - 1]!;
    return q.selections.find((s) => s !== q.answer)!;
};
const attempts = demoAttempts.map((a, i) => ({
    _id: oid(4, i + 1),
    userId: U(1),
    questionId: Q(a.q),
    submittedAnswer: a.wrong ? wrongAnswer(a.q) : questions[a.q - 1]!.answer,
    isCorrect: !a.wrong,
    solvedAt: ago(a.day, 7, 1),
    solveTime: a.seconds,
}));
const history = demoAttempts.map((a, i) => ({
    _id: oid(5, i + 1),
    alarmId: `local-alarm-${(i % 2) + 1}`,
    userId: U(1),
    questionId: Q(a.q),
    result: a.result,
    startedAt: ago(a.day, 7, 0),
    completedAt: ago(a.day, 7, 1),
}));

// 거래 합계가 계정 잔액과 같다: +100 -10 +50 -10 -10 = 120
const transactions = [
    { _id: oid(6, 1), userId: U(1), amount: 100, type: '충전', description: '코인 100개 충전', createdAt: ago(10) },
    { _id: oid(6, 2), userId: U(1), amount: -10, type: '사용', description: '알람 해제에 코인 사용', createdAt: ago(6, 7, 1) },
    { _id: oid(6, 3), userId: U(1), amount: 50, type: '충전', description: '코인 50개 충전', createdAt: ago(5) },
    { _id: oid(6, 4), userId: U(1), amount: -10, type: '사용', description: '알람 해제에 코인 사용', createdAt: ago(3, 7, 1) },
    { _id: oid(6, 5), userId: U(1), amount: -10, type: '환불', description: '결제 취소로 코인 회수', createdAt: ago(1) },
];
const coinAccounts = [
    { _id: oid(7, 1), userId: U(1), balance: 120 },
    { _id: oid(7, 2), userId: U(2), balance: 0 },
];
const payments = [
    { _id: oid(8, 1), userId: U(1), productId: 'coin_100', amount: 1100, status: '완료', transactionId: 'dummy-txn-0001', createdAt: ago(10) },
    { _id: oid(8, 2), userId: U(1), productId: 'coin_50', amount: 600, status: '완료', transactionId: 'dummy-txn-0002', createdAt: ago(5) },
    { _id: oid(8, 3), userId: U(1), productId: 'coin_50', amount: 600, status: '취소', transactionId: 'dummy-txn-0003', createdAt: ago(1) },
];

// _id 기준으로 덮어쓰거나 새로 넣는다.
async function upsertAll(
    model: mongoose.Model<any>,
    docs: { _id: mongoose.Types.ObjectId }[],
) {
    await model.bulkWrite(
        docs.map((doc) => ({
            replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true },
        })),
    );
    return docs.length;
}

async function seed() {
    if (process.env['NODE_ENV'] === 'production' || process.env['VERCEL']) {
        throw new Error('Seeding is not allowed in production.');
    }
    const uri = process.env['MONGODB_URI'];
    if (!uri) throw new Error('MONGODB_URI is required.');
    await connectDB(uri);

    const counts = {
        user: await upsertAll(User, users),
        question: await upsertAll(Question, questions),
        notice: await upsertAll(Notice, notices),
        question_attempt: await upsertAll(QuestionAttempt, attempts),
        alarm_history: await upsertAll(AlarmHistory, history),
        coin_transaction: await upsertAll(CoinTransaction, transactions),
        coin_account: (await CoinAccount.bulkWrite(coinAccounts.map((account) => ({
            updateOne: {
                filter: { _id: account._id },
                update: { $setOnInsert: account },
                upsert: true,
            },
        })))).upsertedCount,
        payment: await upsertAll(Payment, payments),
    };

    for (const user of users) {
        await Password.updateOne(
            { userId: user._id },
            { userId: user._id, password: await hashPassword(DEMO_PASSWORD) },
            { upsert: true },
        );
    }
    console.log('Seeded:', counts);
}

seed()
    .catch((error: Error) => {
        // 연결 오류에 접속 정보가 있을 수 있어 이름만 출력한다.
        console.error('Seed failed:', error.name);
        process.exitCode = 1;
    })
    .finally(() => disconnectDB());
