# 학습 알람 API (로컬 개발 전용)

아직 개발 전용입니다. 프로덕션 환경 및 Vercel에서는 시작을 차단하고,
로컬 서버는 `127.0.0.1`에만 바인딩합니다. 인터넷에 공개하지 마세요.

## 실행

Node.js 22.9 이상에서 `npm install` 후 `.env.dev`에 `MONGODB_URI`를 설정합니다.
`.env.sample`을 참고하세요. URI는 Git에 올리지 마세요.

```sh
npm run dev
npm test
npm run build
npm start
```

DB 이름은 URI에 포함된 이름과 무관하게 `studyalarm1_dev`로 지정됩니다.
서버 주소는 `http://127.0.0.1:3000`입니다. 실제 MongoDB 연결에 실패하면
서버가 시작되지 않습니다. 테스트는 DB에 쓰지 않습니다.

## 코드 구조

- `src/server.ts`: DB 플러그인 등록과 로컬 서버 실행
- `src/app.ts`: Fastify 생성, 공통 플러그인과 라우트 등록
- `src/plugins/`: MongoDB 연결 캐싱·종료(`connectDB.ts`, `database.ts`)와 공통 오류 처리
- `src/routes/`: 사용자, 문제, 공지, 알람, 코인 도메인별 API
- `src/schemas/`: 컬렉션별 Mongoose 모델 및 공통 스키마 옵션
- `src/utils/validation.ts`: 라우트에서 공유하는 요청 검증 규칙

## API

요청과 응답은 JSON이며 날짜는 ISO 8601 문자열입니다. 문서의 `id`는 MongoDB
ObjectId 문자열입니다. 목록은 배열을 반환하며 `limit`(기본 50, 최대 100)과
`skip`(기본 0)을 지원합니다. 유효하지 않은 요청은 400, 없는 단일 문서는
404를 반환합니다.

| 메서드 | 경로           | 내용                                                                             |
| ------ | -------------- | -------------------------------------------------------------------------------- |
| POST   | `/auth/signup` | `name`(고유), `password`(8~128자), 선택적 `email`. 비밀번호는 scrypt 해시로 저장 |
| POST   | `/auth/login`  | `name`, `password` → `{ token, expiresAt, user }`. 실패 시 401                   |
| POST   | `/auth/logout` | `Authorization: Bearer <token>` 세션 삭제 → 204. 없거나 만료된 토큰은 401        |
| GET    | `/health`      | 서버 상태                                                                        |

아래 API는 모두 `Authorization: Bearer <token>` 이 필요하며, `userId` 는 로그인한 본인의 ID만 허용됩니다(다르면 403). `(관리자)` API는 추가로 `x-admin-token` 헤더가 `.env` 의 `ADMIN_TOKEN` 과 같아야 합니다. 값이 없으면 항상 403입니다.

| 메서드 | 경로                            | 내용                                                                               |
| ------ | ------------------------------- | ---------------------------------------------------------------------------------- |
| GET    | `/users/:id`                    | 사용자 조회                                                                        |
| DELETE | `/users/:id`                    | 본인 탈퇴. 사용자·비밀번호·세션·코인 계정 삭제                                     |
| GET    | `/questions`, `/questions/:id`  | 문제 목록/상세                                                                     |
| POST   | `/questions` (관리자)           | `topic`, `prompt`, `question`, `selections`, `answer`, `explanation`, `difficulty` |
| GET    | `/notices`, `/notices/:id`      | 공지 목록/상세 (고정 공지 우선)                                                    |
| POST   | `/notices` (관리자)             | `title`, `content`, `isPinned`                                                     |
| GET    | `/question-attempts?userId=...` | 사용자 문제 풀이 목록                                                              |
| POST   | `/question-attempts`            | `userId`, `questionId`, `submittedAnswer`, `solvedAt`, `solveTime`(초)             |
| GET    | `/alarm-history?userId=...`     | 사용자 알람 기록 목록                                                              |
| POST   | `/alarm-history`                | `alarmId`, `userId`, `questionId`, `result`, `startedAt`, `completedAt`            |
| GET    | `/coin-account?userId=...`      | 코인 계정 조회 (없으면 404)                                                        |
| GET    | `/coin-transactions?userId=...` | 코인 거래 목록                                                                     |
| GET    | `/payments?userId=...`          | 결제 목록                                                                          |
| GET    | `/coin-products`                | 테스트 충전 상품 목록                                                              |
| POST   | `/payments`                     | 테스트 결제로 코인 충전                                                            |
| POST   | `/coin-transactions`            | 코인 사용                                                                          |

사용자 및 문제 ID는 서버에 존재해야 기록을 생성할 수 있습니다. 문제 정답은
선택지 중 하나여야 하며, 제출 답변의 정오 여부는 서버에서 계산합니다.
`createdAt`은 서버에서 생성합니다. `alarmId`는 앱에서 관리하는 로컬 알람의
식별자입니다. 알람과 설정 자체는 앱 로컬에서 관리합니다.

로그인 세션은 7일 후 자동 만료되며 DB에는 토큰의
해시만 저장합니다. 로그인은 IP+이름당 10분에 5회, 가입은 IP당 시간당 10회로 제한하며(서버 메모리 기준)
서버리스에서는 인스턴스마다 따로 계산되므로 배포 시 Redis 등 공유 저장소가 필요합니다.
실제 결제 검증, 코인 환불, 앱 API 연동은 구현되어 있지 않습니다. Vercel 배포 전에는 이들을
별도로 설계하고 서버리스 진입점과 연결 재사용을 구현해야 합니다.

## 테스트 코인 결제

가입 시 잔액 0의 코인 계정이 생성됩니다. 상품은 `coin_50`(50코인, 600원)과
`coin_100`(100코인, 1,100원)입니다. 금액은 서버에서 정하며 실제 결제는
일어나지 않습니다. 테스트 결제는 production과 Vercel에서 차단됩니다.

- 충전: `POST /payments`에 `{"requestId":"<UUID>","productId":"coin_100"}`.
- 사용: `POST /coin-transactions`에
  `{"requestId":"<UUID>","amount":10,"description":"알람 해제"}`.
  수량은 1~1,000,000의 정수이며 잔액 부족 시 409입니다. 충전 후 잔액이
  1,000,000,000을 넘는 요청도 409입니다.
- 각각 `balance`, `transaction`, 그리고 충전 시 `payment`를 반환합니다.
  사용자 ID는 토큰에서 가져옵니다. 최초 성공은 201, 같은 요청 재시도는 200입니다.
  네트워크 오류 시 같은 UUID와 같은 요청 내용으로 재시도해야 중복 차감·충전을
  막을 수 있습니다. 같은 UUID를 다른 내용에 재사용하면 409입니다.

단독 MongoDB에서도 잔액과 거래가 함께 변경되도록 새 거래는 `coin_account`
문서에 저장됩니다. 조회 API는 기존 `coin_transaction`, `payment` 내역과
함께 반환합니다. 탈퇴하면 계정을 잠근 뒤 새 거래들을 해당 컬렉션에 보관하고,
코인 계정과 사용자·비밀번호·세션을 삭제합니다. 알람·문제 풀이 및 모든 코인·결제
기록은 유지됩니다. 탈퇴가 실패하면 같은 세션으로 다시 요청할 수 있습니다.
가입과 탈퇴의 여러 컬렉션 변경 자체는 트랜잭션이 아니며, 프로세스 중단 시 부분
정리가 남아 수동 복구가 필요할 수 있습니다. 코인 계정 문서는 MongoDB의 16MB
제한을 받으므로 운영 전에 저장 구조를 변경해야 합니다.

## 더미 데이터

`npm run seed` 로 개발 DB에 앱 개발용 더미 데이터를 넣습니다. 기존 더미 코인 계정은
거래 내역이 손실되지 않도록 덮어쓰지 않습니다. 로그인 계정은 `demo` 또는 `tester`,
비밀번호는 `demo-password1` 입니다. 프로덕션 환경에서는 실행되지 않습니다.
