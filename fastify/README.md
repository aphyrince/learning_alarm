# 학습 알람 API (로컬 개발 전용)

인증이 없으므로 다른 사용자의 데이터에 접근할 수 있습니다. 이 서버를 인터넷에
공개하거나 Vercel에 배포하지 마세요. 프로덕션 환경 및 Vercel에서는 시작을
차단하고, 로컬 서버는 `127.0.0.1`에만 바인딩합니다. 모바일 기기에서 직접
접속하려면 추후 인증 및 안전한 네트워크 구성이 필요합니다.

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

| 메서드 | 경로 | 내용 |
| --- | --- | --- |
| GET | `/health` | 서버 상태 |
| POST | `/users` | `name`, 선택적 `email` |
| GET | `/users/:id` | 사용자 조회 |
| GET | `/questions`, `/questions/:id` | 문제 목록/상세 |
| POST | `/questions` | `topic`, `prompt`, `question`, `selections`, `answer`, `explanation`, `difficulty` |
| GET | `/notices`, `/notices/:id` | 공지 목록/상세 (고정 공지 우선) |
| POST | `/notices` | `title`, `content`, `isPinned` |
| GET | `/question-attempts?userId=...` | 사용자 문제 풀이 목록 |
| POST | `/question-attempts` | `userId`, `questionId`, `submittedAnswer`, `solvedAt`, `solveTime`(초) |
| GET | `/alarm-history?userId=...` | 사용자 알람 기록 목록 |
| POST | `/alarm-history` | `alarmId`, `userId`, `questionId`, `result`, `startedAt`, `completedAt` |
| GET | `/coin-account?userId=...` | 코인 계정 조회 (없으면 404) |
| GET | `/coin-transactions?userId=...` | 코인 거래 목록 |
| GET | `/payments?userId=...` | 결제 목록 |

사용자 및 문제 ID는 서버에 존재해야 기록을 생성할 수 있습니다. 문제 정답은
선택지 중 하나여야 하며, 제출 답변의 정오 여부는 서버에서 계산합니다.
`createdAt`은 서버에서 생성합니다. `alarmId`는 앱에서 관리하는 로컬 알람의
식별자입니다. 알람과 설정 자체는 앱 로컬에서 관리합니다.

코인·결제는 조회만 지원합니다. 결제 검증, 코인 충전·사용·환불, 사용자 인증,
관리자 권한, 앱 API 연동은 구현되어 있지 않습니다. Vercel 배포 전에는 이들을
별도로 설계하고 서버리스 진입점과 연결 재사용을 구현해야 합니다.
