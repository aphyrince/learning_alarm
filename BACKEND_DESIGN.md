# 공부 알람 백엔드 기술 설계

## 확장 Phase A: 소셜 인증 및 소비성 결제 계획

아래 기존 설계는 초기 조사 및 목표를 포함하므로, 구현 상태는 이 절과 실제 App API 코드를 우선한다. 기존 인증은 이름과 비밀번호를 사용하며 이메일은 선택 사항이다. 사용자 role은 DB에 존재하고 인증 hook이 조회하지만 현재 관리자 API는 없다. 결제 생성은 비활성화되어 있고, 기존 상품과 가격은 임시 값이다. App API와 Expo만 변경하며 AI Question API는 변경하지 않는다.

- 기존 opaque 세션과 비밀번호 로그인을 유지한다. AuthAccount의 provider 식별자와 사용자 표시 이름은 분리하고 소셜 전용 사용자의 password hash를 nullable로 변경한다. 기존 사용자 데이터는 삭제하지 않고 비밀번호 로그인 수단을 backfill한다.
- Apple nonce와 Naver state는 서버 발급, 만료, 일회성, 요청 소유자 결합을 적용한다. 토큰 서명, issuer, audience 및 만료를 서버에서 검증한다. 이메일 일치로 계정을 자동 연결하지 않으며, 충돌하는 이메일을 기존 User에 덮어쓰지 않는다.
- 사용자 잠금과 고유 제약으로 로그인 수단 연결·해제를 직렬화하고 마지막 로그인 수단 제거를 막는다. 이메일 인증·재설정 토큰은 해시와 만료를 저장한다. 기존 사용자 로그인을 이메일 검증 여부로 차단하지 않는다.
- 코인 상품은 DB에서 관리하고 변경 이력과 유효 시점을 보존한다. Webhook이 늦게 도착해도 구매 시점에 유효한 상품 계약으로 지급량을 결정하며, 계약을 판별할 수 없거나 매핑이 충돌하면 지급을 보류한다. Payment에 구매 시점 상품 및 가격 정보를 스냅샷한다.
- 스토어 결제는 앱이 보낸 Apple 서명 JWS(StoreKit 2)·Google purchaseToken을 서버가 직접 검증한다(Apple은 인증서 체인·ES256 서명, Google은 Play Developer API). DB 트랜잭션에서 Payment, 기존 코인 원장과 잔액을 스토어 거래 ID 기준으로 한 번만 처리한다. 소비성 구매 외에는 지급하지 않고, 환불·취소는 Apple Server Notifications V2와 Google RTDN으로 받아 기존 환불 검토 흐름에 연결한다.
- 잔액이 환불 회수액 이상일 때만 전체 자동 회수하고, 부족하면 아무것도 자동 회수하지 않고 검토 대기한다. 관리자 승인은 현재 잔액을 잠근 뒤 승인된 수량만 회수하고 미회수분과 사유를 감사 기록으로 남긴다. 향후 지급액 자동 차감이나 음수 잔액은 허용하지 않는다.
- 기존 DB role을 신뢰할 수 있는 관리자 권한의 기초로 재사용하고 모든 관리자 route에서 서버 측 권한을 검사한다. 상품 및 환불 관리 변경과 감사 기록은 같은 트랜잭션으로 처리한다. 관리자 role 부여는 공개 API가 아닌 별도 통제된 운영 절차로 제한한다.
- 개발·통합 테스트·스토어 Sandbox의 DB와 Webhook 설정을 분리한다. 테스트 이벤트가 운영 잔액에 들어가지 않도록 환경을 fail-closed 검증한다. Mock 충전은 기본적으로 비활성화하며, production에서는 명시적인 사용자 UUID 허용 목록이 있을 때만 테스트 계정에 제한한다. 실제 스토어 결제 모드와 동시에 켤 수 없다.
- B: 스키마와 비파괴 migration, C–G: 인증 provider·세션·계정·이메일, H–I: 상품·Webhook·원장·환불·관리자, J: Expo Development Build, K: 실제 PostgreSQL 통합 테스트 및 문서화를 순차 진행한다. 각 단계별 검증 및 외부 서비스 설정 미완료 사항을 보고한다.

### 확장 구현 현황

- 인증·계정 연결 및 이메일 토큰 서버 코드는 구현되었으며 이메일 중복 시 별도 계정, 연결 충돌, 마지막 수단 보호와 세션 폐기를 embedded PostgreSQL에서도 테스트했다. 실제 인증 제공자, 이메일 발송 서비스 및 Neon 검증은 남았다. 라이브 이메일 발송 어댑터는 아직 없다.
- 스토어 결제 검증과 원장 처리는 기본 비활성화(`STORE_PURCHASE_MODE=disabled`)다. sandbox 모드는 Apple Sandbox/Google 테스트 구매만, live 모드는 운영 구매만 처리한다. 거래 중복 방지, 잔액 잠금, 롤백, 전액 회수와 환불 역전의 기초 구현은 embedded PostgreSQL 테스트와 로컬 서명 JWS·가짜 Google 응답으로만 확인했다.
- 환불 금액과 통화가 구매 기록과 일치하지 않거나 확인할 수 없는 경우에는 잔액이 충분해도 자동 회수하지 않고 검토한다. 잔액 부족 시에도 전액 보류한다. 순서 역전 및 모호한 이벤트는 검토 상태로 남는다.
- 신규 `/v1/store-coin-products`는 가격 없는 DB 상품 메타데이터다. 기존 `/coin-products` 및 `/v1/coin-products`는 호환성을 위한 임시 고정 가격이므로 실제 구매에 사용하면 안 된다.
- 관리자 전용 상품 버전 등록·조회와 환불 검토·승인·거절은 감사 기록과 함께 구현했으며 embedded PostgreSQL에서 일부 검증했다. Expo 네이티브 패키지와 Apple capability 및 연동 가이드는 추가했지만 로그인·구매 UI는 연결하지 않았다. 일반 이벤트 검토·재처리와 스토어 Sandbox 검증은 아직 미완료다. 다중 연결 PostgreSQL 테스트는 작성했지만 실행할 테스트 DB가 없어 미검증이다. Mock이나 embedded PostgreSQL 결과를 실제 서비스 검증으로 간주하지 않는다.
- 샌드박스 모드는 `NODE_ENV=production`에서 금지한다. Vercel의 해당 설정에서도 활성화할 수 없으며, 샌드박스 실행 시 별도 DB가 필수다.

> 상태: 설계 기준 문서. Phase 1(독립 Fastify 기반), Phase 2(Drizzle 스키마·Neon 연결 설정), Phase 3(사용자·인증 API), Phase 4(알람 CRUD API), Phase 5(문제 조회·풀이 API), Phase 6(코인 원장·거래 처리), Phase 7(AI 서버 기본 구조·서버 간 인증), Phase 8(GPT·Claude·Gemini 및 Mock provider 어댑터), Phase 9(구조화 문제 생성·교차 검증 파이프라인), Phase 10(App API 작업 저장·AI 서버 연동), Phase 11(교차 서버 통합·예외 처리 테스트), Phase 12(Vercel 설정 및 운영 문서)가 구현되었다. 실제 Neon 연결, 마이그레이션 적용, 외부 provider 호출, Vercel 배포는 수행하지 않았다.

## 1. 요약 및 설계 결정

- **App API**와 **AI Question API**를 별도 Fastify 애플리케이션과 Vercel 프로젝트로 배포한다. 사용자 인증·DB 접근은 App API만 담당하고, AI 서버는 작업 입력을 받아 검증된 문제 결과만 반환한다.
- 기존 앱의 필드명(`studyPrompt`, `difficulty`, `selections`, `solveTime`)과 페이지네이션(`limit`, `skip`) 및 가능한 한 기존 경로를 유지한다. 신규 계약은 `/v1`로 버전 관리한다. 앱이 구버전 응답을 안전하게 처리할 수 있는 범위에서만 구형 경로를 호환 alias로 제공한다.
- 알람 풀이와 코인 보상·차감은 클라이언트가 아니라 서버가 판정한다. 답안은 풀이 전에는 API 응답에 포함하지 않는다. 이 원칙을 지키려면 일부 풀이 UI/API 연동을 작게 변경해야 한다.
- 코인 잔액은 거래 원장과 동일 DB 트랜잭션으로 갱신한다. 모든 변경 요청에는 사용자 범위 멱등성 키를 적용한다.
- AI 생성은 오래 걸릴 수 있으므로 `202 Accepted` 작업 생성 후 외부 큐를 통한 비동기 실행과 상태 조회를 기본으로 한다. 앱 서버와 AI 서버 사이에 DB 연결을 만들지 않는다.
- Postgres는 Neon pooled endpoint와 서버리스 재사용 연결을 사용한다. DB 트랜잭션이 필요한 코인·풀이 처리는 HTTP 단일 쿼리 전용 드라이버가 아닌 트랜잭션 가능한 드라이버로 구현한다.

## 2. 기존 Expo 앱 및 개발 서버 분석

### 앱에서 확인한 기능과 계약

| 도메인        | 현재 앱 계약 및 동작                                                                                                                                                                                                                                                      |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 인증          | `POST /auth/signup` `{name,password,email?}` → User, `POST /auth/login` → `{token,expiresAt,user}`, `POST /auth/logout`, Bearer 토큰 인증. 앱은 로그인 토큰을 SecureStore에 저장한다.                                                                                     |
| 사용자        | `GET /users/{userId}`, `DELETE /users/{userId}`. 앱은 본인 ID를 경로/쿼리/본문 일부에 포함한다. 서버 권한 검사는 반드시 인증 토큰 사용자로 수행해야 한다.                                                                                                                 |
| 알람          | 알람 CRUD는 현재 `useAlarmStore`의 Zustand persist 기기 저장소에서만 동작한다. 필드는 `id,userId,time,repeatDays,isEnabled,memo?,studyPrompt,difficulty`. OS 알림 스케줄 역시 기기에서 처리한다.                                                                          |
| 문제          | `/questions?limit&skip`, `/questions/{id}` 조회와 `/question-attempts?userId&limit&skip`, `POST /question-attempts` 계약이 있다. 문제 타입은 `topic,prompt,question,selections,answer,explanation,difficulty,createdAt`; 풀이는 `submittedAnswer,solvedAt,solveTime`이다. |
| 알람 기록     | `/alarm-history` 목록·생성 함수가 정의되어 있으나, 조사한 알람 실행 흐름에서 생성 함수를 호출하지 않는다.                                                                                                                                                                 |
| 코인          | `/coin-account?userId`, `/coin-products`, `/coin-transactions`, `/payments` 계약. 차감/구매 입력에는 `requestId`가 있다. 풀이 오답·포기는 앱이 100 코인을 차감하도록 요청한다.                                                                                            |
| 설정/공지     | 테마·글자 크기·언어·알림 설정은 현재 Zustand 기기 저장소다. 공지는 `/notices` 조회 계약이 있다. 통계 화면은 아직 구현되지 않았다.                                                                                                                                         |
| 네트워크/캐시 | API URL은 `EXPO_PUBLIC_API_URL`, 인증은 Bearer 토큰이다. Zod로 응답을 파싱하고 TanStack Query 캐시를 영구 저장하며 일반 쿼리의 `staleTime`/`gcTime`이 무한이다.                                                                                                           |

근거가 되는 앱 구현: [요청/인증](./expo_app/src/lib/api/request.ts), [알람 로컬 저장](./expo_app/src/features/alarm/hooks/useAlarmStore.ts), [알람 모델](./expo_app/src/features/alarm/types/Alarm.ts), [문제 계약](./expo_app/src/features/question/api/questions.ts), [풀이 입력](./expo_app/src/features/question/api/attempts.ts), [더미 문제 생성](./expo_app/src/features/question/api/dummyQuestion.ts), [코인 차감](./expo_app/src/features/coin/api/spend.ts), [풀이 화면](./expo_app/src/app/execution/solving.tsx).

### 현재 서버 및 설계상 주요 차이

현재 [Fastify 서버](./fastify/src/app.ts)는 Mongoose/MongoDB를 사용하고, [시작 진입점](./fastify/src/server.ts)은 `NODE_ENV=production` 또는 Vercel에서 실행을 명시적으로 막는다. 현재 서버는 배포 가능한 기반이 아니다. 기존 라우트는 직접 Mongoose 모델을 호출하고 Route/Service/Repository 분리가 없다. App API/AI 서버, Neon, Drizzle, OpenAPI, 비동기 문제 작업은 아직 확인되지 않았다.

먼저 해결해야 할 문제:

1. **답안 유출:** `/questions`와 `/questions/{id}`가 `answer`를 포함하며, 풀이 화면도 로컬에서 `selected === question.answer`로 정오를 판정한다. 이는 사용자에게 정답을 사전 노출하고 결과를 조작하게 한다. 공개 Question 응답에서는 답안을 제거하고, 제출 endpoint에서 DB의 정답으로 채점해야 한다.
2. **풀이·보상 경로 미연결:** 앱은 `createAttempt`와 `createAlarmHistory`를 호출하지 않는다. 현재 서버의 풀이 생성도 `isCorrect`만 기록하고 코인 보상/차감을 같은 트랜잭션으로 처리하지 않는다. 정답 판정과 시도 기록·코인 원장을 서버에서 함께 처리하는 API 연동이 필요하다.
3. **알람은 서버에 없음:** CRUD와 사용자 간 동기화 API가 없으며, 기기 저장소가 원본이다. 서버 동기화를 도입하면 기존 기기 알람을 최초 로그인 시 업로드하는 이전 절차가 필요하다. OS 알림 스케줄은 계속 기기 책임으로 둘 수 있다.
4. **잘못된 생성 데이터:** 현재 `requestQuestion`은 학습 주제와 무관한 하드코딩 문제를 반환한다. 생성 실패·비동기 작업 상태·중복 요청 방지 또한 없다.
5. **결제는 테스트 기능:** `/payments`는 임의의 테스트 거래 ID로 코인을 충전하며 운영/Vercel에서는 비활성화돼 있다. 실제 결제 검증/webhook이 없으므로 이를 실제 결제로 오해하면 안 된다.
6. **마이그레이션 위험:** 구형 API는 Mongo ObjectId 형식에 의존한다. 앱의 Query 캐시는 무기한 보존되므로 같은 query key로 DB/응답을 바꾸면 구형 캐시가 남을 수 있다. DB cutover와 앱 버전 변경 시 캐시 namespace/version을 바꾸거나 사용자 캐시를 제거해야 한다.

`expo_app/app.json`, `expo_app/package.json`, `expo_app/package-lock.json`, `expo_app/eas.json`에는 조사 시작 시 기존 변경 사항이 있었다. 본 설계 작업에서는 이를 수정하지 않았다.

## 3. 책임 분리 및 요청 흐름

```text
Expo 앱 --Bearer--> App API (Fastify, Vercel) --Drizzle--> Neon PostgreSQL
                             |
                             +--서명된 큐 메시지--> Queue
                                                    |
                                                    v
                                    AI Question API (Fastify, Vercel)
                                    OpenAI / Anthropic / Google
                                                    |
                                      서명된 결과 callback
                                                    v
                                               App API
```

### App API

인증·프로필·설정·알람·문제 및 풀이·코인·공지·결제 상태·AI 생성 작업의 소유자다. 모든 사용자 리소스 조회는 `request.auth.userId` 기준으로 필터한다. 클라이언트가 보내는 `userId`는 신뢰하지 않는다. 필요하면 구형 호환 요청에서 토큰 주체와 불일치 시 403을 반환한다.

### AI Question API

작업 ID, 알람에서 스냅샷한 프롬프트/난이도, 요청 제한 정보만 입력으로 받는다. 사용자 ID는 불투명한 참조 값으로 취급하고 DB를 조회하지 않는다. 생성 결과는 호출한 App API worker에 응답한다. 사용자 인증, 코인, 장기 저장, 직접 SQL 접근은 하지 않는다.

App API는 PostgreSQL에 멱등성 키가 있는 generation job을 저장한다. 유료 알람 준비의 소유자 상태 조회가 해당 queued job만 원자적으로 claim하고 AI Question API를 호출한다. App API는 응답을 재검증하고 Question과 job 성공 상태를 한 트랜잭션으로 저장한 뒤 문제를 반환한다. Expo는 준비 상태를 polling하고 문제가 준비되면 polling을 중지한다. 이 흐름은 Vercel Cron을 요구하지 않는다. worker 재처리는 provider 호출 결과가 불확실할 때 중복 비용을 피하기 위해 기본적으로 동일 job을 재실행하지 않는다.

### 알람 풀이 시퀀스

1. 앱이 알람 세션 시작을 멱등성 키와 함께 App API에 요청한다. API는 소유권·활성 상태·잔액 정책을 검증하고 prompt/difficulty snapshot으로 생성 작업을 만든다.
2. 생성 작업은 `202`와 `{sessionId,jobId,status}`를 반환한다. 앱은 소유권을 확인하는 세션 상태 조회를 polling하고 성공 시 풀이 가능한 공개 문제를 받는다. 최대 polling 시간과 지수 backoff를 둔다.
3. 앱은 `POST /v1/alarm-sessions/{id}/answer`로 답안을 제출한다. API는 정답 판정, 풀이 저장, 해당 정책에 따른 코인 원장/잔액 변경, 알람 기록을 한 Postgres 트랜잭션으로 실행한다. 같은 세션/요청의 재전송은 저장된 결과를 반환한다.
4. 알람 알림 자체의 예약·취소는 기존처럼 기기가 담당한다. 기기 offline 동작과 서버 풀이/보상 결과가 충돌하는 경우는 화면에 명시적으로 복구 상태를 표시한다.

## 4. PostgreSQL 데이터 모델

모든 테이블은 `created_at timestamptz not null default now()`를 가진다. 수정 가능한 엔티티에는 `updated_at`을 둔다. 식별자는 DB UUID이며 앱에는 문자열로 반환한다. 삭제되는 알람/문제에는 `deleted_at`을 둔다. 통화/코인은 정수 `bigint`로 저장하고 부동소수점은 사용하지 않는다.

```text
users 1--1 user_settings
users 1--N sessions
users 1--N alarms 1--N alarm_repeat_days
alarms 1--N alarm_sessions N--1 question_generation_jobs
users 1--N question_generation_jobs 1--0..1 questions
users 1--N question_attempts N--1 questions
users 1--1 coin_accounts 1--N coin_transactions
users 1--N alarm_histories N--0..1 alarms/questions
question_attempts 1--0..1 reward coin_transactions (source unique)
users 1--N question_reward_claims N--1 questions (one reward per user/question)
```

| 테이블                     | 핵심 컬럼·제약                                                                                                                                                                                                                                                                                                                                                           |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `users`                    | `id uuid PK`, `name`, `normalized_name UNIQUE`, `email NULL UNIQUE`, `password_hash`, `created_at`, `updated_at`, `deleted_at`. 이메일은 현 앱처럼 선택 사항. 비밀번호 해시 외 평문은 저장하지 않는다.                                                                                                                                                                   |
| `user_settings`            | `user_id PK/FK`, `theme`, `font_size`, `language`, `updated_at`. 현재 로컬 전용 설정을 동기화할 때 사용. 알림 권한은 OS/device 상태이므로 서버 사용자 설정과 구분한다.                                                                                                                                                                                                   |
| `sessions`                 | `id uuid`, `user_id FK`, `token_hash UNIQUE`, `expires_at`, `revoked_at`, `created_at`; 인증 토큰 원문은 DB에 저장하지 않는다. `user_id,expires_at` 인덱스.                                                                                                                                                                                                              |
| `alarms`                   | `id uuid`, `user_id FK`, `time time`, `timezone text`, `is_enabled bool`, `memo text NULL`, `study_prompt text`, `difficulty`, `revision int`, `created_at`, `updated_at`, `deleted_at`. `(user_id,deleted_at)` 인덱스.                                                                                                                                                  |
| `alarm_repeat_days`        | `alarm_id FK`, `weekday smallint CHECK 0..6`, `PRIMARY KEY(alarm_id,weekday)`. API에는 기존처럼 숫자 배열 `repeatDays`로 조립한다.                                                                                                                                                                                                                                       |
| `alarm_sessions`           | `id uuid`, `user_id FK`, `alarm_id FK`, `generation_job_id UNIQUE FK`, `question_id NULL FK`, `status`, `idempotency_key`, `started_at`, `completed_at NULL`, `expires_at`; `UNIQUE(user_id,idempotency_key)`. 한 번의 알람 실행과 그 비동기 생성/제출을 연결한다.                                                                                                       |
| `questions`                | `id uuid`, `owner_user_id NULL FK`(공용 문제면 NULL), `generation_job_id UNIQUE FK`, `topic`, `prompt`, `question`, `selections jsonb`, `answer`, `explanation`, `difficulty`, `validation_summary jsonb`, `created_at`, `deleted_at`. `answer`는 내부 채점용이며 공개 응답 DTO에서 제외한다.                                                                            |
| `question_attempts`        | `id uuid`, `user_id FK`, `question_id FK`, `alarm_session_id NULL UNIQUE FK`, `submitted_answer`, `is_correct`, `solved_at`, `solve_time_seconds`, `idempotency_key`, `created_at`; `UNIQUE(user_id,idempotency_key)`. 풀이 목록 인덱스 `(user_id,solved_at DESC,id DESC)`.                                                                                              |
| `question_reward_claims`   | `user_id FK`, `question_id FK`, `question_attempt_id UNIQUE FK`, `created_at`; `PRIMARY KEY(user_id,question_id)`. 한 사용자가 같은 문제의 재풀이로 보상을 반복 획득하지 못하게 한다(제품 승인 필요).                                                                                                                                                                    |
| `coin_accounts`            | `user_id PK/FK`, `balance bigint CHECK(balance>=0)`, `updated_at`. 잔액은 원장과 같은 트랜잭션에서 갱신하는 projection이다.                                                                                                                                                                                                                                              |
| `coin_transactions`        | `id uuid`, `user_id FK`, `amount bigint CHECK(amount<>0)`, `type`, `description`, `idempotency_key`, `source_type`, `source_id`, `balance_after bigint`, `created_at`; `UNIQUE(user_id,idempotency_key)` 및 보상/결제 source의 부분 unique 제약. 원장 행은 불변.                                                                                                         |
| `alarm_histories`          | `id uuid`, `user_id FK`, `alarm_id NULL FK`, `question_id NULL FK`, `question_attempt_id NULL UNIQUE FK`, `result`, `started_at`, `completed_at`, `created_at`. 사용자별 `(user_id,started_at DESC,id DESC)` 인덱스. 삭제된 알람을 위해 알람은 soft delete.                                                                                                              |
| `question_generation_jobs` | `id uuid`, `user_id FK`, `alarm_id NULL FK`, `idempotency_key`, `request_hash`, `prompt_snapshot`, `difficulty_snapshot`, `status`, `attempt_count`, `failure_code NULL`, `provider_usage jsonb`, `created_at`, `updated_at`, `expires_at`; `UNIQUE(user_id,idempotency_key)`, `(status,created_at)` 인덱스. 생성된 Question은 `questions.generation_job_id`로 연결한다. |
| `payments`                 | `id uuid`, `user_id FK`, `provider`, `provider_transaction_id`, `product_id`, `price_minor`, `coin_amount`, `status`, `idempotency_key`, `created_at`, `updated_at`; `UNIQUE(provider,provider_transaction_id)`로 provider webhook 중복 처리를 보장.                                                                                                                     |
| `notices`                  | `id uuid`, `title`, `content`, `is_pinned`, `created_at`, `updated_at`, `deleted_at`. `(is_pinned,created_at DESC)` 인덱스. 관리자 권한으로 작성한다.                                                                                                                                                                                                                    |

FK는 사용자 삭제 방식에 맞춰 정의한다. 계정 삭제는 사용자 진입을 soft-delete 처리하고 세션을 폐기한 뒤, 제품의 보존/규제 정책에 따라 PII를 제거하고 거래 원장은 익명화 보존하는 방식을 권장한다. 기존 앱은 계정과 코인 내역을 모두 지운다고 안내하므로, 법적 보존 및 삭제 정책 승인 전에 그와 다른 보존 동작을 확정하지 않는다.

### 원자성 및 중복 방지

- 코인 변경: 사용자 `coin_accounts` 행을 `SELECT ... FOR UPDATE`로 잠그고 잔액 조건을 확인한다. 같은 DB 트랜잭션에서 원장 삽입과 잔액 갱신을 완료한다. 부족 잔액은 409 또는 도메인별 `INSUFFICIENT_BALANCE`로 응답하고 음수 잔액을 허용하지 않는다.
- 풀이: `(user_id,idempotency_key)` unique로 시도 중복을 차단한다. 같은 트랜잭션에서 `is_correct`를 저장된 정답으로 계산하고, 보상/차감 원장 및 잔액, 알람 기록을 기록한다. 각 보상은 `(source_type,source_id)` unique로도 단 한 번만 발생한다.
- AI 작업: 같은 사용자/키의 같은 payload는 기존 작업을 반환한다. 같은 키에 다른 `request_hash`면 409다. 유니크 인덱스를 최종 중복 방지 수단으로 삼고 앱 메모리 락에 의존하지 않는다.

## 5. REST API 계약

신규 기준 prefix는 `/v1`; JSON 필드명은 기존 camelCase를 유지한다. 페이지네이션은 `limit`(기본 50, 최대 100)와 `skip`을 지원해 클라이언트 변경을 최소화한다. 신규 무한 스크롤에는 cursor를 추가할 수 있으나 현 단계에는 범위를 늘리지 않는다. 컬렉션은 `{items, pagination}`을 권장하나 기존 앱이 배열을 파싱하므로, `/v1` 전환 시 앱 파서도 함께 변경한다. 기존 alias는 구형 배열 응답을 유지한다.

| 메서드·경로                                          | 권한               | 동작 및 응답 요약                                                                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /v1/auth/signup`                               | 공개               | `{name,password,email?}` → 201 User. 이름 중복 409. 기존 가입은 자동 로그인하지 않음.                                                                                                                                                                                                                                                                                                                                          |
| `POST /v1/auth/login`                                | 공개               | `{name,password}` → 200 `{token,expiresAt,user}`. 기존 응답 유지.                                                                                                                                                                                                                                                                                                                                                              |
| `POST /v1/auth/logout`                               | Bearer             | 현재 세션 폐기 → 204.                                                                                                                                                                                                                                                                                                                                                                                                          |
| `GET /v1/users/me`                                   | Bearer             | 본인 공개 프로필. `GET /users/{id}` alias는 토큰과 ID가 일치할 때만 유지.                                                                                                                                                                                                                                                                                                                                                      |
| `DELETE /v1/users/me`                                | Bearer             | 재인증/삭제 정책 검증 후 세션 폐기 및 계정 삭제 흐름.                                                                                                                                                                                                                                                                                                                                                                          |
| `GET/PATCH /v1/me/settings`                          | Bearer             | 사용자 설정 읽기/일부 변경.                                                                                                                                                                                                                                                                                                                                                                                                    |
| `GET/POST /v1/alarms`                                | Bearer             | 본인 알람 목록/생성. 목록 응답은 기존 `Alarm` shape와 `repeatDays` 배열.                                                                                                                                                                                                                                                                                                                                                       |
| `GET/PATCH/DELETE /v1/alarms/{id}`                   | Bearer             | 본인 소유 검사. 삭제는 soft delete. PATCH는 revision/updatedAt 기반 충돌 검사 지원.                                                                                                                                                                                                                                                                                                                                            |
| `POST /v1/alarms/{id}/sessions`                      | Bearer             | `{requestId}`로 풀이/생성 작업 시작. 즉시 준비되지 않으면 202 `{jobId,status}`.                                                                                                                                                                                                                                                                                                                                                |
| `GET /v1/alarm-sessions/{id}`                        | Bearer             | 소유한 알람 세션의 생성 상태 및 완료된 공개 문제 조회.                                                                                                                                                                                                                                                                                                                                                                         |
| `POST /v1/alarm-sessions/{id}/answer`                | Bearer             | `{requestId,submittedAnswer}`. 세션에 귀속된 시도·정오 판정·알람 기록·필요한 원장 변경을 단일 트랜잭션으로 처리.                                                                                                                                                                                                                                                                                                               |
| `POST /v1/question-generation-jobs`                  | Bearer             | `{requestId,alarmId}`. 서버가 소유·활성 알람에서 prompt/difficulty를 스냅샷하고 멱등성 처리 후 202를 반환한다. 클라이언트가 임의 프롬프트를 지정하지 않는다.                                                                                                                                                                                                                                                                   |
| `GET /v1/question-generation-jobs/{id}`              | Bearer             | 소유한 작업만 `queued/running/succeeded/failed` 상태 조회. 완료 결과에는 공개 Question만 포함한다.                                                                                                                                                                                                                                                                                                                             |
| `GET /internal/v1/question-generation-jobs/process`  | `CRON_SECRET`      | 선택적 외부/수동 worker가 다음 queued job 하나를 처리한다. 일반 Expo 준비 흐름은 사용하지 않는다.                                                                                                                                                                                                                                                                                                                              |
| `POST /internal/v1/question-generation-jobs/process` | `AI_SERVICE_TOKEN` | 신뢰된 서비스가 다음 queued job 하나를 처리한다.                                                                                                                                                                                                                                                                                                                                                                               |
| `GET /v1/questions`, `GET /v1/questions/{id}`        | Bearer             | 기존 topic/prompt/question/selections/difficulty/createdAt shape. **answer/explanation 미포함.**                                                                                                                                                                                                                                                                                                                               |
| `POST /v1/question-attempts`                         | Bearer             | 일반 문제 풀이 `{requestId?,questionId,submittedAnswer,solveTime}`. 서버 채점 결과와 correctAnswer/explanation을 제출 후 반환. 이전 클라이언트 입력 호환을 위해 `userId`/`solvedAt`을 선택적으로 허용하되 사용자 ID는 토큰에서 결정하고 기록 시각은 서버가 정한다. 요청 ID가 없으면 결정적 payload hash로 중복 요청을 제한한다. 정답 보상은 `QUESTION_CORRECT_REWARD_COINS`가 0보다 클 때에만 최초 청구에 원자적으로 지급한다. |
| `GET /v1/question-attempts`                          | Bearer             | 본인 기록 페이지. `userId`는 토큰에서 결정. 구형 쿼리는 불일치 시 거부. 정답/해설은 본인이 이미 제출한 문제에 한해 포함한다.                                                                                                                                                                                                                                                                                                   |
| `GET /v1/alarm-history`                              | Bearer             | 본인 알람 기록 페이지.                                                                                                                                                                                                                                                                                                                                                                                                         |
| `GET /v1/coin-account`                               | Bearer             | 토큰 사용자 잔액.                                                                                                                                                                                                                                                                                                                                                                                                              |
| `GET /v1/coin-transactions`, `GET /v1/payments`      | Bearer             | 본인 거래·결제 기록 페이지.                                                                                                                                                                                                                                                                                                                                                                                                    |
| `GET /v1/coin-products`                              | Bearer             | 서버 설정된 상품 목록.                                                                                                                                                                                                                                                                                                                                                                                                         |
| `POST /v1/coin-transactions`                         | Bearer             | 기존 앱의 알람 문제 오답/포기 차감 요청. 서버 고정 금액(`ALARM_PENALTY_COINS`)과 사유 allowlist를 검증하고 잔액·원장을 원자 변경한다. 동일 requestId 재요청은 원장 행을 재사용한다.                                                                                                                                                                                                                                            |
| `POST /v1/payments`                                  | Bearer             | 기본 `503 PAYMENT_PROVIDER_UNAVAILABLE`. `MOCK_COIN_PURCHASES=enabled`일 때 로컬 개발 또는 production 허용 목록 계정에만 가짜 테스트 충전을 제공한다.                                                                                                                                                                                                                                                                       |
| `POST /v1/alarms/{id}/dismissals`                    | Bearer             | 명시적 코인 사용 알람 해제. `{requestId}`; 차감과 기록을 원자 처리. 기존 임의 설명형 `POST /coin-transactions`는 호환 기간에만 허용하거나 종료.                                                                                                                                                                                                                                                                                |
| `GET /v1/notices`, `GET /v1/notices/{id}`            | Bearer             | 공지 조회. 관리자 쓰기 API는 별도 관리자 인증.                                                                                                                                                                                                                                                                                                                                                                                 |
| `GET /health`, `GET /ready`                          | 내부/모니터링      | 프로세스 liveness 및 DB/의존성 readiness를 분리. 민감한 구성 정보는 반환하지 않음.                                                                                                                                                                                                                                                                                                                                             |

인증 헤더는 `Authorization: Bearer <token>`. 기존 클라이언트가 일부 경로/본문에 `userId`를 보내더라도 권한 기준으로 사용하지 않는다. 경로 내 리소스가 다른 사용자 소유면 정보 노출을 막기 위해 404로 응답하는 정책을 기본으로 한다.

### 공통 응답과 상태 코드

```json
{
    "error": {
        "code": "INSUFFICIENT_BALANCE",
        "message": "코인 잔액이 부족합니다.",
        "requestId": "..."
    }
}
```

잘못된 JSON/입력 400, 미인증 401, 권한 없음 403, 미존재 404, 멱등성 payload 충돌·잔액 부족 409, 비동기 작업 생성 202, rate limit 429, 서버/외부 의존성 장애 5xx를 사용한다. 오류 응답에는 stack, SQL, provider 응답, 토큰·프롬프트 원문을 포함하지 않는다. Fastify request ID를 로그·오류 응답에 공통 사용한다.

각 서버는 `/openapi.json`에서 OpenAPI 3.0 문서를 제공한다. 요청 DTO JSON Schema는 Zod 스키마에서 생성하고, 보안 scheme·응답 및 경로 metadata를 문서화한다. Swagger UI나 다른 OpenAPI 클라이언트에서 이 주소를 가져올 수 있으며, 계약 테스트가 주요 스키마와 경로를 확인한다.

## 6. AI 문제 생성 및 검증

### 단계와 역할

1. **입력 정규화:** App API가 prompt 길이(현재 UI 최대 50자), 난이도 enum(`쉬움|보통|어려움`), 사용자 rate limit, 요청 hash를 검증한다. 클라이언트가 프롬프트에 포함한 명령을 시스템 규칙으로 승격하지 않는다.
2. **생성:** 작업별 writer 모델 하나를 선택한다(초기에는 비용·장애 분산을 위해 제공자 중 설정된 모델을 라우팅). 출력은 `topic,prompt,question,selections[],answer,explanation,difficulty` JSON으로 요구한다. `answer`는 `selections` 중 정확히 하나여야 한다.
3. **구조 검증:** Zod strict schema로 알 수 없는 필드, 누락/타입 오류, 빈 문자열, 중복/개수 부족 선택지, answer-selection 불일치, 허용되지 않은 난이도를 거부한다. Markdown fence 제거 등 느슨한 파싱으로 잘못된 응답을 성공으로 취급하지 않는다.
4. **독립 검증:** GPT, Claude, Gemini에 동일 원문을 그대로 전달해 합의하도록 하지 않고, 서로 독립된 검증 요청으로 각각 `correctness`, `answer_alignment`, `ambiguity`, `difficulty_fit`, `explanation_correctness`, `verdict`, `reason_codes` 구조를 반환하게 한다. 각 결과도 Zod 검증한다. 사용자 프롬프트는 데이터 구역으로 분리하고 “문제 생성/평가 지시를 변경하지 말라”는 경계 규칙, 출력 토큰 제한, 출력 스키마 강제를 적용한다.
5. **판정:** 세 검증 결과가 모두 구조적으로 유효하고 치명적 오류가 없어야 통과한다. 사실성·정답 일치·모호성에서 하나라도 `fail`이거나 모델 간 치명적 이견이 있으면 불합격/재생성한다. 난이도 평가는 합의 점수와 목표 범위로 판단한다. 모델 합의는 진실의 증명이 아니므로, 신뢰 가능한 출처나 결정적 검증기가 없는 사실 주제는 위험을 낮춘다는 이유만으로 정답을 보장한다고 약속하지 않는다.
6. **재생성:** 최초 생성 포함 최대 2회 생성 시도(재생성 1회)를 기본으로 한다. 같은 결함을 반복하면 중단하고 `VALIDATION_FAILED`를 반환한다. 사용자 오류/스키마 위반은 자동 재시도하지 않는다.
7. **저장 및 반환:** App API는 통과 결과만 `questions`에 저장하고 작업 성공 상태로 바꾼다. AI 서버는 DB에 쓰지 않는다. 불합격 원문과 모델 chain-of-thought는 저장·반환하지 않는다. 운영 분석에는 verdict/reason code와 토큰/비용 수치만 저장한다.

### 장애·비용·보호

- 세 검증기를 병렬 호출하고 단일 요청 deadline을 둔다. 제공자별 timeout, 동시성 제한, 토큰 cap, 요청별/사용자별 비용 한도를 적용한다.
- 재시도는 네트워크 오류·429·일시 5xx만 exponential backoff+jitter 및 `Retry-After` 범위에서 제한한다. 4xx/잘못된 schema/검증 실패는 제공자 호출을 무한 반복하지 않는다.
- 세 독립 검증 중 요구된 검증기 수에 도달하지 않거나 제공자 장애가 지속되면 fail closed로 작업 실패 처리한다. 선택적으로 일시 장애 때 “검증 미완료” 결과를 허용하는 우회는 품질 보증을 깨므로 기본 제공하지 않는다.
- AI API 키는 Vercel 환경변수에만 둔다. 입력/응답 전체를 일반 로그에 남기지 않고 사용자·IP별 쿼터, 전역 분당 예산, 최대 동시 작업 수를 둔다.
- 멱등성은 App DB의 `(user_id,idempotency_key)`와 request hash로 보장한다. Queue redelivery와 AI callback도 job ID/state transition으로 중복 적용을 막는다.
- AI 서버 간 인증은 TLS 위에 짧은 만료의 service token 또는 HMAC 서명(timestamp 포함)을 사용한다. replay 방지, audience 검증, 비밀 회전, IP/요청 rate limit을 적용한다. 사용자 Bearer 토큰을 AI provider에 전달하지 않는다.

## 7. 프로젝트 구조 제안

모노레포에서 두 배포 앱을 독립 package/Vercel root로 유지한다. 추후 별도 Git 저장소로 나누더라도 public DTO/OpenAPI 계약만 명시적으로 복제하고 DB/비밀 환경변수는 공유하지 않는다.

```text
apps/
  app-api/
    src/server.ts                # Vercel Fastify 진입점, warm instance 재사용
    vercel.json                  # generation worker Cron
    src/{app,config,plugins}/
    src/modules/{auth,users,settings,alarms,questions,coins,notices}/
      routes.ts schemas.ts service.ts repository.ts
    src/db/{client,schema,migrations}/
    src/lib/{errors,logger,auth}/
  ai-question-api/
    src/server.ts                # 독립 Vercel Fastify 진입점
    vercel.json
    src/{app,config,plugins}/
    src/modules/{jobs,generation,validation,providers}/
    src/lib/{schemas,prompts,errors,logger}/
packages/
  contracts/                     # 공개 Zod DTO/OpenAPI 타입만 공유 가능
```

공유 패키지는 실제 중복이 확인되기 전까지 최소화한다. AI provider SDK나 DB schema를 앱 간 공유하지 않는다. 각 package는 `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, lint, unit/integration test를 활성화한다.

## 8. Vercel·Neon 운영 설계

- 각 Vercel 프로젝트의 Root Directory는 `apps/app-api` 또는 `apps/ai-question-api`다. Vercel Fastify 지원이 `src/server.ts`를 자동 감지하므로 별도 Node 어댑터는 두지 않는다. `functions` 설정에는 `api/` 아래에 실제 존재하는 함수 경로만 지정하고, Fastify 함수의 180초 max duration은 지원되는 플랜에서 Vercel 프로젝트 설정으로 지정한다. 동일 모듈의 warm 인스턴스를 재사용한다.
- Neon pooled connection string을 사용한다. PostgreSQL 드라이버와 Drizzle client는 모듈 단위 singleton, 낮은 pool size/짧은 connect timeout으로 두고 함수 concurrency 전체가 DB connection budget을 넘지 않도록 모니터링한다. 트랜잭션은 같은 connection에서 수행한다. Vercel 요청 종료 때 공유 pool을 매 요청마다 닫지 않는다.
- 서버리스 인스턴스별 메모리 rate limit만으로는 전역 한도가 보장되지 않는다. 공유 저장소/관리형 rate-limit backend 또는 gateway 한도를 사용하고, 계정별 AI 비용 quota는 App DB에서 원자적으로 집계한다.
- 알람 준비 작업은 App API의 소유자 상태 polling 요청이 해당 `question_generation_jobs` 행을 `FOR UPDATE SKIP LOCKED`로 claim하고 AI API를 호출한다. 이 요청은 문제 준비가 끝날 때까지 열려 있다. Expo는 ready 응답과 문제를 받으면 polling을 멈춘다. 이 경로에는 Vercel Cron이 필요 없다. 내부 worker route는 선택적 수동/외부 처리를 위해 유지한다.
- 현재 worker는 provider 결과가 불확실할 때 같은 job을 자동 재실행하지 않고 terminal failure로 바꿔 중복 비용을 방지한다. queued 만료와 stale running job도 실패 처리한다. 이를 재시도하도록 바꿀 때는 AI service의 durable idempotency ledger 또는 callback/outbox를 먼저 설계해야 한다.
- 타임아웃은 함수 최대 실행시간보다 짧게 명시한다. 기본 `AI_JOB_TIMEOUT_MS=100000`, App-to-AI `AI_QUESTION_API_TIMEOUT_MS=120000`이며, Vercel Hobby Fluid Function 기본/최대 실행시간 300초보다 짧다. 프로젝트의 함수 시간 제한을 낮게 설정한 경우에는 이 값을 그 제한에 맞춘다. provider 호출은 취소 신호를 전달하고 비용 상한에 도달하면 중단한다.
- 환경별로 `DATABASE_URL`, 양쪽에서 일치하는 `AI_SERVICE_TOKEN`, `AI_QUESTION_API_URL`, provider API keys 및 비용 설정을 분리한다. `CRON_SECRET`은 선택적 worker 호출에만 필요하다. 로그인 세션은 충분한 엔트로피의 난수 opaque token을 생성하고 해시만 저장한다. Expo에 노출 가능한 `EXPO_PUBLIC_*`에는 API base URL 외 비밀을 넣지 않는다.
- Vercel에서 readiness, structured redacted logs, request/job correlation ID, 오류율·p95 latency·DB 연결·queue 지연·provider별 비용/실패율을 모니터링한다.

## 9. 마이그레이션 및 단계별 구현 계획

1. **계약 고정:** 기존 앱 API 호출/타입과 응답 샘플을 기준으로 OpenAPI 초안을 확정한다. 답안 비노출, 코인 보상/차감 규칙, 계정 삭제, 실제 결제 사업자 결정을 승인한다.
2. **기반 구성:** 두 Fastify package, strict TypeScript, env Zod 검증, 공통 오류/로그, `/health`·`/ready`, Vercel handler와 Neon Drizzle client를 만든다.
3. **스키마/인증:** 마이그레이션, User/Settings/Sessions/CoinAccount와 password hash, bearer session, rate limit, owner enforcement를 만든다. 중복 사용자 및 테스트를 먼저 적용한다.
4. **기존 데이터 이전:** MongoDB의 실제 컬렉션·인덱스·문서 수를 사전 확인하고 snapshot/backup 후 mapping table로 Mongo ObjectId와 새 UUID 간 참조를 유지하며 batch import한다. 특히 CoinAccount 내장 entries와 기존 CoinTransaction/Payment 컬렉션을 거래 ID 기준으로 중복 제거하고 잔액을 대조한다. User/password, coin ledger, Question/Attempt/History, Notice 관계와 집계 잔액을 대조한다. 원문 비밀번호나 API secret은 export하지 않는다. dry run 및 row-count/balance reconciliation 후 cutover한다.
5. **호환 앱 API:** 인증·프로필·공지·코인 읽기와 기존 이름의 경로 alias를 구현한다. 응답 DTO를 기존 Zod 파서와 비교하는 contract test를 둔다. `/v1` 신규 응답은 envelope/pagination 규칙을 별도 테스트한다.
6. **알람 동기화:** 알람 CRUD/settings를 추가하고 앱 로컬 알람을 최초 업로드하는 명시적 동기화 단계를 배포한다. 로컬 알림 동작은 유지한다. 다중 기기 편집 충돌은 revision 기반으로 알린다.
7. **AI job pipeline:** queue/outbox, AI 서버 인증, provider adapter, structured generation/review schema, 비용/timeout/retry, callback 및 상태 조회를 구현한다. Fake provider로 테스트하고 실제 API 키 없이 파이프라인 통합 검증이 가능하도록 한다.
8. **풀이·원장 원자화:** 서버 채점, 중복 풀이 방지, 보상/패널티/알람 이력을 트랜잭션으로 묶는다. 클라이언트가 시도 제출을 호출하도록 필요한 최소 UI/API 변경을 한다. 동시 요청, 동일 키 재시도, 다른 키 잔액 경쟁 테스트를 수행한다.
9. **운영 컷오버:** staging에서 기존 Mongo와 Neon 결과를 대조하고 앱 cache namespace/version을 올린다. Vercel 환경변수/도메인/queue 재시도·DLQ/알림을 확인한 뒤 점진 배포한다. 이전 API 종료는 구버전 앱 지원 기간과 데이터 확인 후 별도 결정한다.

## 10. 테스트 및 승인 필요 항목

필수 자동화: Zod 입력/출력 schema, 인증 만료·사용자간 접근 차단, API compatibility, migration import/reconciliation, DB rollback, coin balance 비음수 및 중복 보상 방지, 동시 같은 키·다른 키 요청, AI malformed JSON/Prompt injection/모델 불일치/제공자 장애/429/timeout, 중복 queue callback, rate limit/비용 한도.

구현 전에 확정할 제품 정책:

1. 정답 보상 코인 수(현재 앱에서 정의된 값 없음). 제안: 운영 설정에서 조정 가능하게 두고 승인 전에는 보상 기능을 비활성화한다.
2. 잔액이 100 미만일 때 현재 앱은 문제 없이 알람을 끈다. 이 동작을 유지할지, 무료 종료/충전 유도/문제 없는 해제 중 어떤 정책으로 공식화할지.
3. “알람 해제에 코인 사용”의 가격 및 오답/포기 차감(현재 앱 상수는 100) 규칙을 단일 서버 정책으로 확정할 것.
4. 실제 결제 provider 및 환불/webhook 검증 흐름. 미확정 상태에서 기존 테스트 구매 endpoint를 운영 충전으로 승격하지 않는다.
5. 계정 삭제 시 거래/결제 이력 보존 및 개인정보 익명화 기간.
6. 구형 모바일 앱의 지원 기간과 답안 필드 제거를 포함한 강제 업데이트/점진 배포 방식.
