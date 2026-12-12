# 공부 알람 프로젝트 결과 보고서

- **작성 기준일:** 2026-12-07
- **대상:** Expo 모바일 앱, App API, AI Question API, PostgreSQL 스키마
- **작성 기준:** 저장소의 현재 코드와 설정을 바탕으로 정리했다. 기획서에 명시되지 않은 요구사항은 코드에서 역추적한 제안으로 표시하며, 코드 존재를 외부 서비스·실기기 검증 완료로 간주하지 않는다.

## 1. 프로젝트 개요 및 결과 요약

공부 알람이 울리면 사용자가 학습 문제를 풀도록 유도하고, 계정·문제 풀이·코인·구매 정보를 관리하는 모바일 앱과 백엔드 서비스다. 앱은 알람을 기기에 예약하고, 문제 준비와 풀이 제출은 App API를 통해 처리한다. 문제 생성 및 검증은 별도의 AI Question API에 위임한다.

| 구분 | 구현 현황 | 확인이 더 필요한 사항 |
|---|---|---|
| 모바일 앱 | Expo Router 화면, 사용자별 로컬 알람 저장, 알림 및 네이티브 알람 연동, 문제 풀이·결과 화면 | iOS/Android 실기기 전체 수명주기와 권한·제조사별 동작 |
| App API | Fastify 기반 인증, 알람·문제·풀이·코인·문제 준비·구매 및 운영 모듈 | 배포 DB 동시성, 실 스토어·OAuth·이메일 서비스와의 end-to-end 검증 |
| AI Question API | 생성·검증 파이프라인, 입력/출력 검증, 제공자별 제한 | 실제 모델 자격 증명과 비용 한도를 사용한 운영 검증 |
| 데이터 | Drizzle PostgreSQL 스키마와 SQL migration | 배포 PostgreSQL에 migration 적용 및 복구 절차 검증 |

**종합 판단:** 제품 핵심의 상당 부분이 구현되어 있으며 개발·통합 검증 단계다. 소스 코드와 자동화 테스트는 실제 출시 환경의 결제, 이메일, 외부 인증, AI 제공자 및 네이티브 알람을 증명하지 않는다. 기존 [프로젝트 구현 상태 감사](./PROJECT_AUDIT.md)는 2026-12-02 기준이므로 이후 반영된 앱의 문제 준비 흐름과 혼동하지 않도록 한다.

## 2. 환경 분석

### 2.1 기술·실행 환경

| 영역 | 저장소에서 확인된 기술/환경 |
|---|---|
| 모바일 | Expo SDK 58, React Native 0.88, TypeScript, Expo Router, TanStack Query, Zustand, NativeWind |
| 네이티브 알람 | 로컬 Expo 모듈 `alarm-module`; Android 네이티브 서비스/리시버와 iOS AlarmKit 구현. AlarmKit 경로는 iOS 26 이상을 대상으로 하며, 이전 iOS는 알림 기반 대체 경로 사용 |
| App API | Node.js 22.9 이상, TypeScript, Fastify 5, Zod, Drizzle ORM |
| AI API | Node.js, TypeScript, Fastify, Zod. 별도 PostgreSQL 연결 없이 모델 요청 및 검증 처리 |
| 데이터베이스 | PostgreSQL. loopback URL은 node-postgres, 그 외 URL은 Neon serverless 드라이버 사용 |
| AI 제공자 | OpenAI, Anthropic, Google Gemini 어댑터. 라이브 구성에서는 생성 모델 1개와 검증 모델 2개를 구성 |
| 결제·인증 연계 | 서버에서 Apple/Google 스토어 구매 검증, Apple·Google·Naver 소셜 로그인, Resend 이메일 제공자 구현 |
| 배포 설계 | 두 API를 별도 Vercel 프로젝트로 배포하도록 설정 및 문서화. 이 저장소에서 실제 배포 여부는 확인되지 않음 |

앱의 알람 기본 데이터는 기기 저장소에 있으며 네이티브 알람은 Development Build가 필요하다. 알람 권한, OS 버전, 백그라운드 제한 및 기기 제조사 설정에 따라 실제 동작이 달라질 수 있다. iOS 25 이하 알림 대체 경로는 지속 울림·무음/집중 모드 무시를 보장하지 않는다.

### 2.2 기술 동향 분석

본 보고서에서는 외부 시장 규모·경쟁사 자료를 조사하지 않았다. 제품 기회와 수요에 대한 시장성 판단은 별도 조사 대상이다. 코드에서 확인되는 기술 방향은 다음과 같다.

- **크로스플랫폼과 네이티브 기능의 결합:** 공통 앱 UI에 OS 알람 기능을 모듈로 연결한다. 앱 코드 재사용성과 네이티브 알람 제어를 함께 취하는 구조지만, OS별 빌드·실기기 검증 비용이 따른다.
- **생성형 AI와 구조화 검증:** 자유 형식 응답을 그대로 노출하기보다 Zod 구조 검증, 독립 모델 검토, 토큰·동시성·시간 제한 및 재생성 상한을 둔다. 모델 검증은 오류 가능성을 낮추는 방어층이지 정확성을 보증하지 않는다.
- **서버리스와 영속 작업 저장:** 요청이 긴 문제 생성은 PostgreSQL job 상태와 별도 worker 호출로 처리한다. 현재 README는 Vercel Cron이 분당 최대 1건 처리하는 구조를 설명하므로 처리량 확대 시 별도 큐/worker 전략 검토가 필요하다.
- **결제 원장과 멱등 처리:** 잔액 projection, 불변 거래 원장, 요청 키 및 DB 트랜잭션을 활용해 재시도·중복 결제 위험을 줄인다. 운영 스토어 Sandbox 및 실제 PostgreSQL에서 확인하는 절차가 남아 있다.

## 3. 요구사항 분석

아래는 저장소 구현에서 역추적한 요구사항이다. 정식 제품 승인·우선순위 정의가 저장소에서 확인되지 않은 항목은 **추정/제안**으로 본다.

### 3.1 기능 요구사항 정의서

| ID | 기능 요구사항 | 근거 기능/구현 | 상태 |
|---|---|---|---|
| FR-01 | 사용자는 계정을 만들고 로그인/로그아웃하며 프로필을 관리한다. | 이메일·비밀번호, 세션, 소셜 로그인 및 계정 관리 API | 구현됨. 외부 제공자 실환경 확인 필요 |
| FR-02 | 사용자는 알람 시간, 반복 요일, 학습 주제, 난이도 및 알람 옵션을 설정·수정·삭제·정렬한다. | 모바일 Alarm CRUD 및 OS 예약 | 앱 로컬 저장 구현. 서버 알람 CRUD도 있으나 앱과 동기화되지 않음 |
| FR-03 | 알람 발생 시 사용자는 알람을 끄고 준비된 문제를 풀거나 풀이를 포기할 수 있다. | 울림·풀이·결과 화면, 준비 API 및 제출 API | 코드 흐름 구현. 네이티브 실기기 검증 필요 |
| FR-04 | 앱은 알람별 주제·난이도를 이용해 문제를 추천하거나 생성한다. | App API 문제 준비/추천 및 AI Question API 생성·검증 | 구현됨. 라이브 AI Provider 연동은 별도 검증 필요 |
| FR-05 | 서버는 제출 답안을 채점하고 풀이 이력과 결과를 반환한다. | 문제 시도 API 및 사용자별 풀이 목록 | 구현됨. 정답은 제출 전 응답에 포함하지 않도록 설계 |
| FR-06 | 코인 잔액·거래를 조회하고 문제 준비 비용, 오답/포기 차감 및 보상을 처리한다. | coin account/transactions 및 준비 결제 서비스 | 원장·트랜잭션 코드 구현. 정책값 및 동시성 검증 필요 |
| FR-07 | 사용자는 스토어 코인 상품을 조회·구매하고 구매/환불 상태를 확인한다. | Apple/Google 구매 검증, 이벤트·환불 데이터 모델 | 구현되어 있으나 운영 결제 활성화 전 Sandbox 및 운영 검증 필요 |
| FR-08 | 사용자는 공지, 문제 기록, 앱 설정 및 계정 관련 화면을 이용한다. | 공지 API, 로컬 설정, 기록·프로필 화면 | 주요 화면 구현. 세부 기능별 연결 범위는 화면별 확인 필요 |
| FR-09 | 관리자는 상품·가격·환불 등 운영 데이터를 관리한다. | 관리자용 가격·상품·환불 API와 감사 로그 | 일부 구현. 일반 스토어 검토 이벤트 재처리 등 운영 절차 보완 필요 |

### 3.2 비기능 요구사항 정의서

| ID | 요구사항 | 코드에서 확인되는 대응 | 남은 확인 |
|---|---|---|---|
| NFR-01 보안 | 사용자 데이터는 인증 사용자 기준으로 접근 제어한다. | Bearer 세션, 소유권 검사, 비밀번호 해시, 세션 토큰 해시 | 권한 경계와 배포 환경 보안 점검 |
| NFR-02 데이터 무결성 | 중복 요청/거래로 이중 차감·지급이 발생하지 않아야 한다. | DB unique 키, 요청 멱등성, 코인 원장과 잔액 트랜잭션 | 실제 PostgreSQL 다중 연결 테스트 |
| NFR-03 입력 신뢰성 | 요청과 AI 출력을 검증하고 불완전한 생성 결과를 거부한다. | Zod 요청/응답 스키마, AI 생성 및 리뷰 결과 검증 | 라이브 제공자별 실패·한도 동작 |
| NFR-04 장애 복구 | 문제 제출·결과 저장 및 네이티브 알람 종료 상태를 복구할 수 있어야 한다. | 앱 로컬 발생 건/제출/결과 저장 단계, 멱등 제출 재시도 | OS 재부팅·앱 강제 종료 등 실기기 시나리오 |
| NFR-05 개인정보 | 비밀키를 클라이언트에 노출하지 않고 로그에서 인증 정보를 가린다. | 서버 환경변수, 민감 헤더 redaction, 이메일 토큰 hash | 로그·보존·삭제 정책과 운영 데이터 검토 |
| NFR-06 성능/비용 | AI 작업의 실행 시간, 토큰 수, 병렬 호출을 제한한다. | Provider timeout, 토큰 예산, 프로세스별 동시성, job TTL | 사용자/전체 배포 인스턴스 기준 비용 한도와 경보 |
| NFR-07 호환성 | Android/iOS의 알람 정책 및 권한에 맞춰 동작한다. | Android 알람 모듈, iOS AlarmKit/알림 경로, 권한 안내 | 지원 OS/기기 매트릭스 및 수동 승인 기준 |
| NFR-08 운영성 | 서비스 상태 확인, 오류 식별, 변경 이력을 제공한다. | `/health`, `/ready`, requestId, 스토어 이벤트/관리자 로그 스키마 | 실제 모니터링·경보·검토 이벤트 운영 절차 |

### 3.3 주요 유즈케이스

| 사용자/시스템 | 유즈케이스 | 주요 흐름 |
|---|---|---|
| 사용자 | 알람 등록 | 알람 시간·요일·주제·난이도 입력 → 기기 저장 → OS 예약 및 문제 준비 정책 적용 |
| 사용자 | 알람 문제 풀이 | 알람 울림 → 정지 → 서버에 문제 준비 요청/상태 조회 → 문제 응답 → 답안 제출 → 서버 채점·코인 처리 → 결과/해설 표시 |
| 사용자 | 코인 충전 | 상품 조회 → 스토어 결제 → 거래 증빙을 App API에 전달 → 서버 검증/지급 → 거래 완료 처리 |
| 사용자 | 소셜 로그인 | Provider별 challenge 요청 → 네이티브 인증 → App API에서 토큰 검증 → 세션 발급 |
| 운영자 | 환불 검토 | 스토어 이벤트 수신·저장 → 환불/잔액 검토 → 승인/거절 및 감사 이력 기록 |

## 4. 아키텍처 설계

### 4.1 서비스 구성도

```mermaid
flowchart LR
    U[사용자] --> APP[Expo 앱]
    APP --> OS[Android 알람 모듈 / iOS AlarmKit 또는 알림]
    APP -->|HTTPS Bearer API| API[App API - Fastify]
    API --> DB[(PostgreSQL / Neon)]
    API -->|인증된 내부 요청| AI[AI Question API - Fastify]
    AI --> LLM[OpenAI / Anthropic / Gemini]
    API --> CRON[Vercel Cron / Worker]
    CRON --> API
    STORE[App Store / Google Play] -->|알림·구매 증빙| API
    OAUTH[Apple / Google / Naver] --> APP
    APP -->|인증 코드·토큰| API
    MAIL[Resend] --> API
```

App API는 인증, 사용자 데이터, 영속화 및 비즈니스 규칙의 소유자다. AI Question API는 모델 요청/검증을 담당하고 자체 사용자 DB를 두지 않는다. 모바일 알람 예약은 OS에 위임되며 현재 알람 설정의 원본은 사용자별 기기 저장소다. 따라서 DB에 있는 알람 테이블만으로 앱 알람이 자동 동기화되는 구조는 아니다.

### 4.2 문제 준비·풀이 데이터 흐름

```mermaid
sequenceDiagram
    participant App as Expo 앱
    participant OS as OS 알람
    participant API as App API
    participant DB as PostgreSQL
    participant Worker as Cron/Worker
    participant AI as AI Question API
    participant Model as 생성·검증 모델
    OS->>App: 알람 발생 및 정지 이벤트
    App->>API: 문제 준비 요청(localAlarmId, requestId, 설정)
    API->>DB: 준비 비용 예약, preparation 저장
    API->>DB: 추천/생성 job 저장
    Worker->>DB: 대기 job claim
    Worker->>AI: 서버 간 인증된 생성 요청
    AI->>Model: 생성 및 독립 검증
    Model-->>AI: 구조화 응답
    AI-->>Worker: 검증된 문제와 사용량
    Worker->>DB: 문제·job 결과 저장
    App->>API: 준비 상태 polling
    API-->>App: 공개 문제(정답 제외)
    App->>API: 답안·requestId 제출
    API->>DB: 채점, 풀이·원장·잔액 상태 갱신
    API-->>App: 정오·정답·해설·처리 결과
```

오프라인 상태, 준비 실패, 코인 부족, 응답 유실 및 앱 재시작 시에는 기존 저장 상태·요청 ID 기반 복구 경로가 적용된다. AI 작업은 서버 설정에 따라 worker가 처리한다. README에는 Vercel Cron의 처리량이 현재 분당 최대 한 작업으로 설명되어 있으므로 운영 부하와 SLA는 별도 검증 대상이다.

### 4.3 UI/UX 정의서

- **정보구조 원칙:** 알람 실행과 문제 풀이는 주 흐름으로 두고, 기록/설정/계정/코인 기능은 보조 경로로 배치한다.
- **상태 피드백:** 알람 준비 상태 배지, 문제 로딩 표시, 실패 재시도, 잔액 부족 처리 및 결과 저장 오류 안내를 화면에 제공한다.
- **복구 UX:** 문제 풀이 중 뒤로 가기를 막고, 저장된 선택·제출·결과를 앱 재실행 후 복구할 수 있도록 상태를 보존한다.
- **오류 안내:** 알람 권한 미허용 및 OS별 지속 울림 한계를 사전에 알리고, 문제 생성·제출 실패는 다시 시도할 수 있게 한다.
- **기기별 차이:** Android에서는 알람 소리/진동 일부 옵션을 제공한다. iOS 및 대체 알림 경로의 제어 범위가 다르므로 같은 기능으로 보장하지 않는다.

화면 구조와 주요 동작은 [AlarmForm](./expo_app/src/features/alarm/components/AlarmForm.tsx), [AlarmCard](./expo_app/src/features/alarm/components/AlarmCard.tsx), [RingingScreen](./expo_app/src/app/execution/ringing.tsx), [SolvingScreen](./expo_app/src/app/execution/solving.tsx), [CompletedScreen](./expo_app/src/app/execution/completed.tsx)에 근거한다.

## 5. 기능 설계

### 5.1 메뉴 구성도

```text
공부 알람
├─ 알람 (기본 탭)
│  ├─ 알람 목록 / 순서 변경 / 켜기·끄기
│  ├─ 알람 생성·수정
│  └─ 울림 → 문제 풀이 → 결과
├─ 문제 기록
│  ├─ 문제 검색·목록
│  └─ 문제 상세 / 풀이 결과
└─ 설정
   ├─ 프로필 / 로그인·회원가입·이메일 확인
   ├─ 코인 잔액 / 충전 / 거래 내역
   ├─ 테마 / 앱 설정
   ├─ 공지사항
   └─ 앱 정보

비노출/별도 경로: 통계 화면 파일은 있으나 현재 탭 메뉴에서 비활성화되어 있음.
```

### 5.2 화면 설계서(현행 구현 기준)

| 화면 | 화면 구성/기능 | 핵심 전이 |
|---|---|---|
| 알람 홈 | 알람 카드(시간, 반복, 주제, 난이도, 활성 상태, 문제 준비 배지), 생성 버튼 | 카드 선택 → 알람 편집; 생성 버튼 → 알람 생성 |
| 알람 생성·편집 | 시간 선택, 요일 선택, 메모, 주제, 표준/커스텀 난이도, 상위 난이도 비율, 준비 시점, Android 음량·진동 | 입력 검증 후 저장 및 OS 예약 |
| 울리는 중 | 예약 시간/메모, 권한·소리 오류 메시지, 알람 끄기/재시도 | 종료 후 문제 준비 및 풀이로 이동 |
| 문제 풀이 | 주제·난이도, 문제와 선택지, 제출/포기, 오류 재시도 | 제출 → 서버 채점; 결과 화면 |
| 결과 | 정오/포기, 풀이 시간, 코인 정보, 선택지 정답 표시, 해설 | 닫기 → 홈 |
| 문제 기록 | 검색 입력, 문제 목록, 최근 시도 결과 및 새로고침 | 항목 선택 → 문제 상세 |
| 설정 | 사용자 카드, 코인 카드, 충전·테마·앱 설정·공지·정보 항목 | 선택한 하위 화면으로 이동 |
| 로그인/프로필 | 로그인, 회원가입, 이메일 확인, 계정 프로필 | 인증 성공 → 세션 저장 후 앱 복귀 |
| 코인 충전/내역 | 상품/구매, 거래 및 잔액 정보 | 스토어 구매 후 서버 확인 |

### 5.3 엔티티 관계도(ERD)

아래는 30개 PostgreSQL 테이블 중 주요 FK 관계를 나타낸 논리 ERD다. 관리자 작업, 인증 challenge, 단일 설정값 및 일부 다형성 연결은 간결성을 위해 관계선에서 생략했다.

```mermaid
erDiagram
    USERS ||--o| USER_SETTINGS : has
    USERS ||--o{ SESSIONS : owns
    USERS ||--o{ AUTH_ACCOUNTS : links
    USERS ||--o{ ALARMS : owns
    ALARMS ||--o{ ALARM_REPEAT_DAYS : repeats
    USERS ||--o{ QUESTION_GENERATION_JOBS : requests
    ALARMS o|--o{ QUESTION_GENERATION_JOBS : snapshots
    QUESTION_GENERATION_JOBS ||--o| QUESTIONS : generates
    USERS o|--o{ QUESTIONS : owns
    QUESTIONS ||--o{ QUESTION_TAGS : tagged
    USERS ||--o{ QUESTION_RECOMMENDATIONS : receives
    QUESTIONS o|--o{ QUESTION_RECOMMENDATIONS : recommends
    QUESTION_GENERATION_JOBS o|--o{ QUESTION_RECOMMENDATIONS : generates
    USERS ||--o{ QUESTION_PREPARATIONS : pays_for
    QUESTION_RECOMMENDATIONS o|--o{ QUESTION_PREPARATIONS : fulfills
    USERS ||--o{ ALARM_SESSIONS : starts
    ALARMS ||--o{ ALARM_SESSIONS : runs
    QUESTION_GENERATION_JOBS ||--o| ALARM_SESSIONS : creates
    QUESTIONS o|--o{ ALARM_SESSIONS : uses
    USERS ||--o{ QUESTION_ATTEMPTS : submits
    QUESTIONS ||--o{ QUESTION_ATTEMPTS : answered
    ALARM_SESSIONS o|--o| QUESTION_ATTEMPTS : records
    USERS ||--o| COIN_ACCOUNTS : balance
    USERS ||--o{ COIN_TRANSACTIONS : ledger
    QUESTION_ATTEMPTS ||--o| QUESTION_ATTEMPT_REWARDS : reward
    COIN_TRANSACTIONS ||--o| QUESTION_ATTEMPT_REWARDS : credits
    USERS ||--o{ PAYMENTS : purchases
    COIN_TRANSACTIONS o|--o| PAYMENTS : credits
    COIN_PRODUCTS ||--o{ COIN_PRODUCT_VERSIONS : versions
    PAYMENTS ||--o| REFUND_REVIEWS : reviewed
    STORE_EVENTS ||--o{ REFUND_REVIEWS : triggers
    USERS ||--o{ ALARM_HISTORIES : history
    ALARMS o|--o{ ALARM_HISTORIES : refers
    QUESTIONS o|--o{ ALARM_HISTORIES : refers
    QUESTION_ATTEMPTS o|--o| ALARM_HISTORIES : records
    USERS ||--o{ QUESTION_REWARD_CLAIMS : claims
    QUESTIONS ||--o{ QUESTION_REWARD_CLAIMS : rewarded
    QUESTION_ATTEMPTS ||--o| QUESTION_REWARD_CLAIMS : earns
```

`QUESTION_PREPARATIONS.localAlarmId`는 모바일 로컬 알람 UUID이며 `alarms.id` FK가 아니다. 코인 거래의 `sourceType/sourceId`, outbox의 aggregate 식별자도 다형성 참조다. 데이터 보존 및 삭제 정책은 제품·법무 승인 사항으로 별도 확정해야 한다.

### 5.4 테이블 정의서

모든 테이블은 PostgreSQL/Drizzle 스키마에 선언되어 있다. PK/FK 표기는 주요 키 중심의 요약이며, 세부 nullable·길이·검사 제약은 [스키마 디렉터리](./apps/app-api/src/db/schema/)와 [migration 디렉터리](./apps/app-api/drizzle/)를 기준으로 한다.

| 테이블 | 주요 키 | 용도 |
|---|---|---|
| `users` | PK `id` | 사용자, 이메일/비밀번호 해시, 역할 및 삭제 시각 |
| `user_settings` | PK/FK `user_id` | 테마·글자 크기·언어 |
| `sessions` | PK `id`, FK `user_id` | 해시된 Bearer 세션, 만료/폐기 |
| `auth_accounts` | PK `id`, FK `user_id` | email/apple/google/naver 인증 계정 |
| `auth_challenges` | PK `id`, 선택 FK `user_id` | 소셜 로그인·계정연결 challenge |
| `email_tokens` | PK `id`, FK `user_id` | 이메일 확인/재설정용 해시 토큰 |
| `auth_rate_limits` | PK `key_hash` | 인증 시도 제한 카운터 |
| `alarms` | PK `id`, FK `user_id` | 서버 알람 설정, soft delete, revision |
| `alarm_repeat_days` | PK `(alarm_id, weekday)`, FK `alarm_id` | 알람 반복 요일 |
| `question_generation_jobs` | PK `id`, FK `user_id`, 선택 FK `alarm_id` | 비동기 생성 job, 멱등 키·상태·만료 |
| `questions` | PK `id`, 선택 FK `owner_user_id/generation_job_id` | 문제·선택지·정답·해설·검증 정보 |
| `question_tags` | PK `(question_id, tag)`, FK `question_id` | 추천 검색용 주제 태그 |
| `question_recommendations` | PK `id`, FK `user_id`, 선택 FK `question_id/generation_job_id` | 사용자별 추천·생성 연결 |
| `question_preparations` | PK `id`, FK `user_id`, 선택 FK `recommendation_id` | 알람용 준비 비용·패널티·준비 상태 |
| `alarm_sessions` | PK `id`, FK `user_id/alarm_id/generation_job_id`, 선택 FK `question_id` | 서버 알람 풀이 세션 |
| `question_attempts` | PK `id`, FK `user_id/question_id`, 선택 FK `alarm_session_id` | 제출 답·정오·풀이 시간·멱등 키 |
| `question_reward_claims` | PK `(user_id, question_id)`, FK attempt | 사용자/문제 단위 보상 중복 방지 |
| `question_attempt_rewards` | PK/FK `question_attempt_id`, unique FK transaction | 풀이 보상과 코인 거래 연결 |
| `alarm_histories` | PK `id`, FK `user_id`, 선택 FK `alarm_id/question_id/question_attempt_id` | 알람 풀이 결과 기록 |
| `coin_accounts` | PK/FK `user_id` | 사용자 코인 잔액 |
| `coin_transactions` | PK `id`, FK `user_id` | 불변 코인 거래 원장·잔액 스냅샷 |
| `payments` | PK `id`, FK `user_id`, 선택 FK `coin_transaction_id` | 구매 Provider/거래/상태/지급 정보 |
| `coin_products` | PK `id`, unique `product_code` | 코인 상품 코드 |
| `coin_product_versions` | PK `id`, FK `product_id` | 기간·스토어별 상품 버전 및 코인 수량 |
| `question_request_prices` | PK 고정 singleton UUID | 문제 준비 가격·패널티 설정 |
| `store_events` | PK `event_id` | 스토어 알림 원문, 처리 상태·멱등 이벤트 |
| `refund_reviews` | PK `id`, FK `payment_id/event_id` | 환불 검토·회수·승인 정보 |
| `admin_audit_logs` | PK `id`, FK `actor_user_id` | 운영자 행위와 사유/상세 기록 |
| `notices` | PK `id` | 공지사항과 고정/삭제 상태 |
| `outbox_events` | PK `id`, unique `dedupe_key` | 재시도 가능한 이벤트 발행 상태 |

## 6. 개발·구현 결과

### 6.1 프로그램 목록

| 프로그램/모듈 | 주요 책임 |
|---|---|
| `expo_app` | 사용자 UI, 기기 알람 예약, 로컬 알람/풀이 상태, API 호출 및 캐시 |
| `apps/app-api` | 인증·사용자·알람·문제/풀이·코인·결제·공지·준비/추천 API |
| `apps/ai-question-api` | 문제 생성, 결과 구조 검증, 독립 검토, 추천 분석 API |
| `apps/app-api/src/db` | Drizzle 스키마, PostgreSQL/Neon 연결 및 migration 실행 |
| `apps/app-api/src/modules/generation-jobs` | job 생성/조회, worker 처리 및 AI API 호출 |
| `apps/app-api/src/modules/recommendations` | 문제 준비/추천·가격·결제 및 추천 job 처리 |
| `apps/app-api/src/modules/payments` | 스토어 구매 검증, 이벤트, 환불·상품 운영 |
| `expo_app/modules/alarm-module` | Android 및 iOS 네이티브 알람 기능의 Expo 모듈 브리지 |

### 6.2 핵심 소스코드

| 파일 | 핵심 역할 |
|---|---|
| [expo_app/src/app/(tabs)/_layout.tsx](./expo_app/src/app/(tabs)/_layout.tsx) | 앱의 알람·문제 기록·설정 탭 구성 |
| [expo_app/src/features/alarm/hooks/useAlarmStore.ts](./expo_app/src/features/alarm/hooks/useAlarmStore.ts) | 사용자별 로컬 알람 상태·저장·변경 큐 |
| [expo_app/src/features/alarm/notifications/scheduler.ts](./expo_app/src/features/alarm/notifications/scheduler.ts) | OS 알림/네이티브 알람 예약과 동기화 |
| [expo_app/src/app/execution/ringing.tsx](./expo_app/src/app/execution/ringing.tsx) | 알람 종료 및 문제 준비 흐름 |
| [expo_app/src/features/question/api/recommendations.ts](./expo_app/src/features/question/api/recommendations.ts) | 문제 준비 요청과 상태 polling |
| [expo_app/src/app/execution/solving.tsx](./expo_app/src/app/execution/solving.tsx) | 답안 저장·제출·실패 재시도·결과 복구 |
| [apps/app-api/src/server.ts](./apps/app-api/src/server.ts) | App API 구성, 저장소/서비스 연결, 환경별 시작 |
| [apps/app-api/src/application.ts](./apps/app-api/src/application.ts) | 라우트 등록, 인증 hook, 공통 오류·health/readiness 처리 |
| [apps/app-api/src/db/schema/index.ts](./apps/app-api/src/db/schema/index.ts) | Drizzle 데이터 모델 공개 진입점 |
| [apps/app-api/src/modules/recommendations/preparations.ts](./apps/app-api/src/modules/recommendations/preparations.ts) | 알람 문제 준비, 가격 예약·환불/보류·재개 |
| [apps/app-api/src/modules/generation-jobs/service.ts](./apps/app-api/src/modules/generation-jobs/service.ts) | 사용자 job 저장, worker claim, AI 요청 및 결과 저장 흐름 |
| [apps/ai-question-api/src/modules/generation/pipeline.ts](./apps/ai-question-api/src/modules/generation/pipeline.ts) | 생성/검증 Provider 실행 제한, 재시도, 토큰 상한 및 검증 통과 판정 |

### 6.3 데이터 수집·처리 정의서

| 데이터 | 수집 경로 | 처리·저장 |
|---|---|---|
| 계정·인증 정보 | 앱 입력, 소셜 Provider 검증 결과 | App API가 검증하고 사용자/인증 계정 및 해시 토큰 형태로 PostgreSQL 저장 |
| 알람 설정 | 모바일 화면 입력 | 사용자별 기기 저장소와 OS 알람 예약에 사용. 서버 알람 API는 존재하지만 앱 알람 원본과 자동 동기화되지 않음 |
| 문제 입력 | 알람의 주제·난이도·도전 비율 | 준비 요청 및 job 입력으로 정규화·검증하고 App API에 준비/추천 상태 저장 |
| AI 문제·검증 결과 | AI Question API와 외부 모델 Provider | JSON/schema 검증, 검증 모델 리뷰, 실패/비용 제한 후 App API가 영속화 |
| 풀이·코인 | 앱 답안 제출 및 구매 증빙 | App API가 서버 기준 정답 판정, 멱등 키/트랜잭션으로 풀이·잔액·원장 처리 |
| 스토어 이벤트 | Apple/Google 서버 알림 및 구매 확인 | 이벤트 ID와 거래 ID를 기록하고 검증/상태에 따라 지급·검토 처리 |
| 이메일·소셜 인증 | Resend 및 OAuth/OIDC Provider | 서버 측 비밀키로 처리. 실제 운영 자격 증명 구성은 저장소에서 확인되지 않음 |

외부 데이터셋을 크롤링하거나 별도 학습 데이터 파이프라인을 운영하는 코드는 확인되지 않았다. AI Provider 전송 시 사용자 주제/문제 관련 입력이 외부 서비스로 전달될 수 있으므로 개인정보 최소화, Provider 약관, 보존 및 고지 정책을 운영 전 확정해야 한다.

## 7. 검증 및 후속 조치

기존 [프로젝트 구현 상태 감사](./PROJECT_AUDIT.md)는 2026-12-02에 App API 54개 통과·1개 건너뜀, AI Question API 24개 통과, Drizzle 검사 통과를 기록했다. 이는 해당 감사 시점 기록이며 본 보고서 작성 과정에서 테스트를 재실행하지 않았다. 별도 PostgreSQL 연결 테스트는 환경 부재로 건너뛰었고, 실제 DB migration, Vercel 배포, 실 스토어·외부 인증 및 AI Provider 호출은 완료 증거가 없다.

### 출시 전 권고 우선순위

1. 별도 테스트용 실제 PostgreSQL에서 전체 migration과 결제/원장 동시성·롤백 테스트를 수행한다.
2. iOS/Android Development Build와 실제 기기에서 알람 권한, 잠금/백그라운드, 앱 강제 종료, 재부팅, 시간대 변경 및 풀이 복구를 점검한다.
3. App Store/Google Play Sandbox에서 구매·중복 이벤트·환불·미완료 거래 복구를 end-to-end로 검증한다. 검증 전 운영 결제는 활성화하지 않는다.
4. Apple/Google/Naver 인증 및 Resend 이메일 발송을 실제 테스트 계정으로 확인하고, 키·redirect·오류·세션 폐기를 점검한다.
5. AI Provider별 호출/실패·토큰 예산·비용 경보를 확인하고, 전체 배포 인스턴스 기준 사용자별 사용량 제한을 추가 검토한다.
6. 알람 서버 동기화, 풀이 이력·데이터 보존, 계정 삭제 및 개인정보 정책을 확정한다. 현재 모바일 알람은 로컬 저장 중심이며 일부 이력·설정 경로는 완전한 동기화가 아니다.
7. 환불 부분 회수 및 스토어 review 이벤트를 위한 운영자 조회·재처리·종결 절차와 감사 로그를 검증한다.
8. Vercel Staging에서 두 API, 별도 DB, readiness, Cron 처리량, 환경변수 및 관측/경보를 검증한 다음 출시 승인 게이트를 정의한다.

## 8. 참고 자료

- [Backend applications README](./apps/README.md)
- [백엔드 기술 설계](./BACKEND_DESIGN.md)
- [프로젝트 구현 상태 감사](./PROJECT_AUDIT.md)
- [App API 스키마](./apps/app-api/src/db/schema/)
- [Drizzle migration](./apps/app-api/drizzle/)
- [Expo 앱](./expo_app/src/app/)
- [네이티브 알람 모듈](./expo_app/modules/alarm-module/)
