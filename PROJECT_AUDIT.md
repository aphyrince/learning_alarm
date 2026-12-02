# 프로젝트 구현 상태 감사

**기준일:** 2026-12-02
**범위:** App API, AI Question API, Drizzle 스키마와 SQL 마이그레이션, 인증·결제·관리자 기능, Expo 앱 연동, 테스트, 환경변수 및 Vercel 설정
**제한:** 이번 감사에서는 애플리케이션 코드를 변경하지 않았다. 시작 시 이미 수정 상태였던 `BACKEND_DESIGN.md`는 그대로 보존했다.

## 요약

백엔드의 주요 모듈과 비즈니스 로직은 구현되어 있고 로컬 테스트가 통과한다. 그러나 실제 Neon/PostgreSQL 연결과 Vercel 배포, 소셜 공급자 및 RevenueCat 운영 환경은 검증되지 않았다. RevenueCat 처리는 현재 샌드박스 전용이며, Expo 앱은 소셜 로그인·실제 인앱 구매·서버 알람 동기화·실제 AI 문제 생성을 사용하지 않는다.

**현재 상태는 개발 및 통합 검증 단계이며 운영 출시 준비 완료로 볼 수 없다.** 특히 실 PostgreSQL 동시성 테스트, RevenueCat 운영 처리와 관리 흐름, Expo 구매 및 인증 연동, 이메일 발송 어댑터를 보완하고 검증하기 전에는 운영 결제나 사용자 트래픽을 활성화하지 않아야 한다.

### 판정 기준

- **구현 및 테스트 완료:** 코드와 자동화 테스트에서 동작을 확인함. 외부 실서비스 검증과는 구분한다.
- **구현되었지만 실제 환경 검증 미완료:** 기능 코드는 있으나 실 PostgreSQL 또는 외부 서비스·배포 환경에서 확인되지 않음.
- **일부 구현 또는 앱 연동 미완료:** 백엔드 일부는 존재하지만 사용 흐름이 끊겼거나 클라이언트 통합·운영 기능이 부족함.
- **미구현:** 현재 코드에서 요구 기능을 확인할 수 없음.

## 기능별 상태

| 항목 | 판정 | 근거 및 제한 |
|---|---|---|
| App API와 AI Question API 분리 | **구현 및 테스트 완료** | 두 Fastify 앱, 각 설정·환경 예시·Vercel 설정이 있고 테스트가 통과했다. 실 배포는 검증하지 않았다. |
| API 버전·입력 검증·OpenAPI | **구현 및 테스트 완료** | `/v1` 경로, Zod 검증, `/openapi.json` 제공 코드가 확인된다. 운영 배포에서 문서 노출과 계약 호환성은 확인되지 않았다. |
| Drizzle 스키마와 마이그레이션 | **구현 및 테스트 완료** | `drizzle-kit check`가 통과했고, 생성 스키마 비교도 `No schema changes`였다. 다섯 SQL 마이그레이션을 PGlite에서 실행했다. |
| 실제 Neon/PostgreSQL 적용 및 동시성 | **구현되었지만 실제 환경 검증 미완료** | Neon Serverless Pool 접근 코드와 별도 PostgreSQL 테스트는 있지만, `DATABASE_URL`/`TEST_DATABASE_URL`이 설정되지 않아 실제 DB에는 연결하지 않았다. |
| 이메일·비밀번호 인증 및 세션 | **구현되었지만 실제 환경 검증 미완료** | 비밀번호 인증, 7일 세션, 세션 만료·폐기, 이메일 검증·재설정 토큰 로직과 DB 기반 인증 rate limit이 있다. 실제 이메일 발송은 검증되지 않았다. |
| Apple·Google·Naver 소셜 로그인 | **구현되었지만 실제 환경 검증 미완료** | Apple/Google OIDC 검증과 Naver OAuth 토큰 교환·프로필 조회 코드, 계정 연결·해제 코드가 있다. 테스트는 mock 또는 로컬 입력 검증이며 실제 공급자 통신과 앱 흐름은 확인하지 않았다. |
| 이메일 발송 | **일부 구현 또는 앱 연동 미완료** | 이메일 Provider 인터페이스와 Mock Provider는 있다. 라이브 발송 Provider는 없으며 기본 설정은 비활성화다. |
| RevenueCat Webhook·구매 원장 | **일부 구현 또는 앱 연동 미완료** | 샌드박스 이벤트 검증, 중복 방지, 결제/원장/잔액 트랜잭션 처리가 있다. Sandbox/Store에서 검증되지 않았고 운영 모드는 제공되지 않는다. |
| 환불·코인 원장 및 관리자 | **일부 구현 또는 앱 연동 미완료** | 코인 지급·회수·환불 취소 처리가 트랜잭션으로 구성되어 있다. 관리자 환불 승인 상태 문제와 미처리 이벤트의 운영 도구 부재가 있다. |
| 알람 CRUD | **일부 구현 또는 앱 연동 미완료** | 서버 API는 사용자 소유권을 확인하며 CRUD를 제공한다. Expo는 서버 API 대신 기기 로컬 Zustand 저장소를 사용한다. |
| 알람 기록 및 다중 기기 동기화 | **미구현** | Expo에서 `/alarm-history`를 호출하지만 App API에 대응 라우트가 없다. 알람의 서버 동기화·기기 간 충돌 처리도 없다. |
| 문제 조회·풀이 | **구현되었지만 실제 환경 검증 미완료** | API와 풀이·보상 로직이 있으며 로컬 테스트에서 검증됐다. Expo의 문제 생성은 여전히 더미 구현이다. |
| AI 생성·교차 검증 서버 | **구현되었지만 실제 환경 검증 미완료** | 구조화 응답 검증, 생성·검증 역할, 세 검증 결과 취합 및 재생성 코드가 있다. 테스트는 Mock 기반이며 실제 OpenAI·Anthropic·Gemini 호출을 하지 않았다. |
| Expo 소셜 로그인·RevenueCat·SecureStore | **일부 구현 또는 앱 연동 미완료** | 일부 네이티브 패키지와 설정은 있으나 로그인·구매·복원 UI 및 RevenueCat 사용자 동기화가 없다. |
| Vercel 배포 | **구현되었지만 실제 환경 검증 미완료** | 두 앱에 개별 `vercel.json`과 Fastify 서버 엔트리포인트가 있다. 빌드·실 배포·환경변수·운영 요청은 검증하지 않았다. |

## 검증한 내용

### 자동화 테스트 및 정적 확인

- `apps/app-api`: **54개 통과, 1개 건너뜀**. 건너뛴 테스트는 별도 PostgreSQL 연결을 사용하는 결제 Webhook 동시성·롤백 테스트다. `TEST_DATABASE_URL`과 `ALLOW_TEST_DATABASE_SCHEMA_CREATE=1`이 필요하다.
- `apps/ai-question-api`: **24개 통과**.
- App API의 `drizzle-kit check`: **통과** (`Everything's fine`).
- 스키마와 최신 Drizzle migration snapshot 비교: **차이 없음**.
- 다섯 migration은 PGlite 통합 테스트에서 실행됐다. 이는 Neon 또는 실제 네트워크 PostgreSQL에 적용되었다는 증거가 아니다.
- PGlite 테스트는 결제 중복 이벤트·거래, 잔액, 원장 및 트랜잭션 실패 동작을 검증한다. PostgreSQL 전용 테스트는 별도 연결 10건 동시 처리를 확인하도록 작성되어 있지만 이번 감사 실행에서는 건너뛰었다.
- Apple/Google/Naver와 RevenueCat, 이메일, OpenAI/Anthropic/Gemini 실서비스에 연결하지 않았다. Mock 또는 로컬 테스트 성공을 실제 공급자 검증으로 간주하지 않았다.

### Expo 및 배포 환경

- Expo SDK 58 기반이며 Apple 인증, AuthSession, SecureStore, `react-native-purchases` 의존성이 선언되어 있다. 패키지 존재만으로 네이티브 플로우가 구현되거나 검증된 것은 아니다.
- 전체 Expo 타입 검사에서는 기존 `example/` 영역 오류가 보고됐다. 해당 영역을 제외한 앱 타입 검사는 통과한 이력이 있으나, 의존성 호환성 검사에는 SDK 기대 버전과 맞지 않는 패키지 경고가 있었다.
- 이전 `npm audit` 결과에서 Expo 의존성 트리의 취약점 7건(critical 1, high 1, moderate 4, low 1)이 보고됐다. 상세 영향 범위 및 현재 설치 버전에서의 재현성은 별도 확인이 필요하다.
- 저장소에서 `.github/workflows` CI 설정은 확인되지 않았다.
- 실제 Vercel 배포, 스토어 Sandbox 구매, Neon 데이터베이스 연결 및 외부 OAuth 로그인은 수행하지 않았다. 환경변수 예시와 코드 경로만 확인했다.

## 발견 사항 및 권고

우선순위: **P0** 운영 활성화 전 차단, **P1** 기능·데이터 무결성의 주요 결함, **P2** 출시 전 또는 규모 확장 전 보완, **P3** 낮은 위험의 개선.

### A-01. 관리자 부분 환불 승인 후 잔여 회수액이 대기열에서 사라짐 — P1

- **문제:** 관리자가 환불 검토 건에 일부 코인만 회수하도록 승인해도 검토 상태가 `approved`로 종료된다. 목록 조회는 `pending`만 포함하므로 남은 회수액을 다시 처리할 수 없다.
- **위치:** [refund-admin.ts](apps/app-api/src/modules/payments/refund-admin.ts#L39), [refund-admin.ts](apps/app-api/src/modules/payments/refund-admin.ts#L59), [refund-admin.ts](apps/app-api/src/modules/payments/refund-admin.ts#L81)
- **현재와 기대:** 현재는 부분 회수 후 검토 건이 종료된다. 남은 금액을 유지 가능한 상태로 두거나 명시적으로 탕감/종결하고 사유를 남겨야 한다.
- **위험:** 환불 회수 원장과 운영 상태가 불일치하고, 미회수 잔액이 후속 조치 없이 남을 수 있다.
- **해결:** 부분 회수 시 미회수 잔액이 남으면 `pending`/`partial` 상태를 유지하고, 완료·포기 상태 전이는 별도 명시적 관리자 결정으로 처리한다. 상태 전이와 원장 기록을 트랜잭션 내에서 테스트한다.

### A-02. Webhook 검토 이벤트를 운영자가 조회·재처리할 경로가 없음 — P1

- **문제:** 미등록 상품, 사용자 매핑 실패 등 검토 대상 이벤트는 `review` 상태로 저장되지만, 관리자 목록은 환불 검토 건만 보여준다. 일반 RevenueCat 이벤트를 조회·수정·재처리할 API가 확인되지 않았다.
- **위치:** [repository.ts](apps/app-api/src/modules/payments/repository.ts#L103), [repository.ts](apps/app-api/src/modules/payments/repository.ts#L56), [refund-admin.ts](apps/app-api/src/modules/payments/refund-admin.ts#L39)
- **현재와 기대:** 이벤트는 저장되나 운영자가 조회하고 원인을 해결해 재처리하는 수단이 없다. 운영 결제에는 실패 이벤트의 가시성과 통제된 재처리가 필요하다.
- **위험:** 유효 구매가 검토 상태로 남아도 발견·복구되지 않거나, webhook 재전송만 반복될 수 있다.
- **해결:** 관리자 전용 검토 이벤트 목록·상세·안전한 재처리/종결 기능, 감사 로그, 알림 및 재처리 멱등성 테스트를 추가한다.

### A-03. 운영 RevenueCat 결제는 구현·활성화되지 않음 — P0

- **문제:** `REVENUECAT_MODE`는 `disabled` 또는 `sandbox`뿐이고, 운영 환경에서 sandbox 처리는 거부된다. 현재 코인 지급 Webhook은 `SANDBOX` 거래를 대상으로 한다.
- **위치:** [env.ts](apps/app-api/src/config/env.ts#L34), [env.ts](apps/app-api/src/config/env.ts#L70), [repository.ts](apps/app-api/src/modules/payments/repository.ts#L74), [products.ts](apps/app-api/src/modules/payments/products.ts#L51)
- **현재와 기대:** 안전한 샌드박스 제한은 있으나 운영 구매를 검증·지급하는 경로는 없다. 이는 의도된 제한이며 구현 완료로 간주해서는 안 된다.
- **위험:** 운영 구매는 지급되지 않거나, sandbox 설정을 잘못 운영에 적용하려다 환경 검증에 막힌다. 운영 테스트 없이 결제를 활성화하면 금전·잔액 불일치가 발생할 수 있다.
- **해결:** 운영 이벤트/스토어 검증, 환경별 자격 증명과 상품 ID, 운영 안전장치, 회계 대사 및 별도 승인 절차를 구현하고 Sandbox 검증 뒤 단계적으로 활성화한다. 그 전에는 운영 결제 비활성 상태를 유지한다.

### A-04. Expo 구매 화면은 실제 구매를 완료할 수 없음 — P1

- **문제:** Expo 상품 API는 구형 `/coin-products`를 호출하고, 결제 요청은 `/payments`로 보낸다. 서버의 이 경로는 지원하지 않는 결제 Provider 오류를 반환한다. 실제 상품 목록 경로는 `/store-coin-products`지만 현재 구매 플로우와 연결되지 않았다.
- **위치:** [products.ts](expo_app/src/features/coin/api/products.ts#L5), [payments.ts](expo_app/src/features/coin/api/payments.ts#L6), [routes.ts](apps/app-api/src/modules/coins/routes.ts#L65), [products.ts](apps/app-api/src/modules/payments/products.ts#L59)
- **현재와 기대:** 화면·클라이언트 API 코드가 존재해도 스토어 결제와 RevenueCat webhook 지급으로 이어지지 않는다. 구매 복원 및 RevenueCat App User ID 동기화도 확인되지 않았다.
- **위험:** 사용자는 결제가 되지 않거나, 추후 UI만 활성화했을 때 구매와 서버 지급 상태가 일치하지 않을 수 있다.
- **해결:** 지원되는 상품 조회와 RevenueCat SDK 구매·복원·로그인 식별자 동기화를 통합하고, 구매 성공 콜백이 아닌 서버 검증된 webhook만 지급 트리거로 사용한다. Sandbox 스토어에서 end-to-end 확인한다.

### A-05. 실 PostgreSQL 연결 및 동시 Webhook 안정성이 미검증 — P1

- **문제:** 실제 PostgreSQL 전용 테스트가 환경변수 부재로 실행되지 않았다. Drizzle 검사와 PGlite 테스트는 실제 Neon 연결, Neon 드라이버 동작, 별도 연결 간 잠금·경쟁을 증명하지 않는다.
- **위치:** [revenuecat-postgres.test.js](apps/app-api/test/revenuecat-postgres.test.js#L10), [client.ts](apps/app-api/src/db/client.ts#L16), [migrate.ts](apps/app-api/src/db/migrate.ts#L9)
- **현재와 기대:** migration SQL과 테스트 로직은 embedded PostgreSQL 호환 엔진에서 확인됐지만, 대상 DB에 적용되거나 독립 연결 동시성에 통과했다는 증거가 없다.
- **위험:** 실 DB의 제약 조건·잠금·드라이버 차이로 migration 실패, 중복 지급, 롤백 누락이 발생할 수 있다.
- **해결:** 데이터가 없는 별도 테스트용 PostgreSQL/Neon DB에서 migration을 실행하고 전용 concurrency 테스트를 수행한다. 운영 DB에는 백업·검토·승인된 migration 절차를 거친다.

### A-06. 이메일 Provider가 없어 인증 메일 발송이 불가능함 — P1

- **문제:** 이메일 발송 로직은 Provider를 호출하지만, 기본 설정은 `disabled`이고 확인된 구현은 Mock뿐이다.
- **위치:** [email-service.ts](apps/app-api/src/modules/auth/email-service.ts#L28), [email-service.ts](apps/app-api/src/modules/auth/email-service.ts#L46), [env.ts](apps/app-api/src/config/env.ts#L29)
- **현재와 기대:** 토큰 생성·검증과 발송 인터페이스는 있으나 라이브 이메일 서비스와의 연결이 없다. 실제 인증·비밀번호 재설정 메일을 전달할 수 있어야 한다.
- **위험:** 이메일 인증 또는 비밀번호 재설정 기능을 운영에서 사용할 수 없다.
- **해결:** 선택한 메일 전송 Provider의 라이브 어댑터, 실패 재시도/전달 관찰, 도메인 인증을 추가한다. 자격 증명은 서버 전용 환경변수로 관리한다.

### A-07. 소셜 계정 사용자의 이메일 추가·변경 절차가 확인되지 않음 — P2

- **문제:** 사용자 API에는 프로필 조회와 삭제가 있으나 본인 계정에 이메일을 추가하거나 변경해 검증을 요청하는 경로가 없다. 재발송 기능은 기존 `user.email`이 있어야 한다.
- **위치:** [users/routes.ts](apps/app-api/src/modules/users/routes.ts#L21), [email-routes.ts](apps/app-api/src/modules/auth/email-routes.ts#L34), [email-service.ts](apps/app-api/src/modules/auth/email-service.ts#L45)
- **현재와 기대:** 이메일 없이 가입한 Apple/Google/Naver 사용자는 이메일 인증·재설정 흐름으로 진입할 수 없다. 이메일을 추가하고 소유권을 확인하는 기능이 필요하다.
- **위험:** 계정 복구 경로가 제한되고 이메일 기반 기능을 제공할 수 없다.
- **해결:** 인증된 사용자의 이메일 추가/변경 요청, 중복 이메일 방지, 검증 전 기존 주소 유지, 검증 완료 후 원자적 반영 절차를 설계한다.

### A-08. Expo 알람이 서버와 동기화되지 않고 알람 기록 API가 없음 — P1

- **문제:** 알람 화면은 사용자별 로컬 Zustand 저장소를 사용한다. 반면 앱은 `/alarm-history` GET/POST를 호출하지만 App API 라우트는 확인되지 않았다.
- **위치:** [useAlarmStore.ts](expo_app/src/features/alarm/hooks/useAlarmStore.ts#L27), [history.ts](expo_app/src/features/alarm/api/history.ts#L12), [routes.ts](apps/app-api/src/modules/alarms/routes.ts#L17)
- **현재와 기대:** 같은 계정으로 다른 기기에서 알람을 볼 수 없으며, 기록 API 호출은 서버에서 처리되지 않는다.
- **위험:** 기기 변경·재설치 시 알람 손실, 다중 기기 상태 불일치, 알람 기록 요청 실패가 발생한다.
- **해결:** 서버 Alarm 및 AlarmHistory API를 앱 클라이언트와 연결하고, 오프라인 변경·중복 요청·충돌 해결 정책을 정한 뒤 점진적으로 로컬 데이터와 병합한다.

### A-09. 실제 앱 문제 생성이 AI API와 연결되지 않음 — P1

- **문제:** 문제 풀이 화면에서 호출하는 `requestQuestion`은 로컬 더미 템플릿으로 문제를 만든다.
- **위치:** [useGeneratedQuestion.ts](expo_app/src/features/question/hooks/useGeneratedQuestion.ts#L16), [dummyQuestion.ts](expo_app/src/features/question/api/dummyQuestion.ts#L60)
- **현재와 기대:** AI Question API의 파이프라인이 있어도 앱에서는 실제 생성 요청을 하지 않는다.
- **위험:** 화면 동작을 실제 AI 기능으로 오인하거나 문제 생성 결과·문제풀이 데이터가 서버 질문과 연결되지 않을 수 있다.
- **해결:** App API의 job 생성·상태 조회·결과 처리 흐름을 앱에 연결하고, 로딩·실패·재시도·중복 요청을 통합 테스트한다.

### A-10. 일반 AI 생성 요청의 전역 사용자별 비용 제한이 확인되지 않음 — P2

- **문제:** AI 생성 서버는 서버 간 토큰 인증과 파이프라인별 동시 호출·토큰 제한이 있지만, 배포 인스턴스 전체에 적용되는 사용자별 요청 한도·비용 예산은 확인되지 않았다. 인증 rate limit도 소셜/이메일 일부 경로에 한정된다.
- **위치:** [routes.ts](apps/ai-question-api/src/modules/generation/routes.ts#L44), [pipeline.ts](apps/ai-question-api/src/modules/generation/pipeline.ts#L175), [social-service.ts](apps/app-api/src/modules/auth/social-service.ts#L33)
- **현재와 기대:** 요청 인증과 개별 작업 내 제한은 존재하지만, 서버리스 다중 인스턴스 전체의 사용량 제한 및 경보가 확인되지 않는다.
- **위험:** 자격 증명 유출 또는 반복 호출로 외부 모델 비용·Rate Limit 초과가 발생할 수 있다.
- **해결:** 사용자/계정 기준 분산 rate limit, 일일 비용·토큰 예산, 작업 중복 방지·대기열 제한 및 비용 알림을 추가하고 부하 테스트한다.

### A-11. Expo 의존성 호환성 및 취약점 검증이 남음 — P2

- **문제:** Expo SDK 호환성 검사에서 일부 패키지 버전 불일치가 보고됐고, 이전 `npm audit`에서 취약점 7건이 집계됐다.
- **위치:** [package.json](expo_app/package.json#L12), [package-lock.json](expo_app/package-lock.json)
- **현재와 기대:** 의존성 설치만으로 Native Build 호환성이나 보안 패치 여부가 증명되지 않았다.
- **위험:** EAS Development Build 또는 스토어 빌드 실패, 알려진 취약한 종속 패키지 사용 가능성이 있다.
- **해결:** Expo 권장 버전으로 호환성을 맞추고, 취약점별 실제 의존 경로·영향을 검토한 뒤 수정 및 재검사를 수행한다. 변경 후 iOS/Android Development Build를 만든다.

## 다음 구현 Phase 제안

이미 있는 기능을 다시 만들기보다, 검증되지 않은 배포 조건과 빠진 연결·운영 기능을 보완하는 순서다.

### Phase L — 전용 PostgreSQL 통합 검증

- **목표:** 실제 PostgreSQL에서 스키마 적용과 중요 트랜잭션을 검증한다.
- **작업:** 전용 폐기 가능 테스트 DB 준비, migration 적용, 스키마 비교, 기존 opt-in Webhook 동시성·롤백 테스트 수행, CI 실행 조건 문서화.
- **선행 조건:** 운영 DB와 분리된 테스트용 PostgreSQL 자격 증명 및 데이터 삭제가 허용되는 빈 테스트 스키마.
- **완료 기준:** 다섯 migration이 빈 테스트 DB에 성공적으로 적용되고, 10개 병렬 중복 구매/환불 요청에도 잔액 및 원장이 일관되며 롤백이 확인됨.
- **테스트:** 새 DB migration, 재실행/중복 방지, 동시 구매·환불, transaction rollback, 코인·문제풀이 회귀 테스트.

### Phase M — 결제 검토·환불 운영 통제

- **목표:** 샌드박스 이벤트와 환불 검토를 운영자가 안전하게 처리할 수 있게 한다.
- **작업:** 부분 회수 상태 전이 수정, 일반 RevenueCat 검토 이벤트 조회·종결·재처리, 관리자 감사 로그·알림, 이벤트 중복 및 거래 대사 확인.
- **선행 조건:** Phase L의 실제 DB 검증. 운영 모드는 계속 비활성화한다.
- **완료 기준:** 미회수 금액이 의도적으로 종결되거나 재검토 가능하며, 저장된 검토 이벤트를 권한 있는 운영자가 추적·처리할 수 있음.
- **테스트:** 부분 회수 반복, 거절/종결, 중복 webhook, 이벤트 ID 충돌, 재처리 실패·성공, 관리자 권한 거부 및 병렬 요청.

### Phase N — 소셜·이메일 계정 관리의 실제 서비스 연결

- **목표:** 서버 Provider 구현을 실제 인증·이메일 복구 흐름으로 마무리한다.
- **작업:** 이메일 라이브 Provider, 소셜 사용자의 이메일 추가/변경·검증, Expo 소셜 인증 흐름 및 SecureStore 저장·세션 해제 연동.
- **선행 조건:** Apple/Google/Naver 앱 등록, 도메인/Redirect URI 설정, 이메일 전송 도메인과 테스트 계정.
- **완료 기준:** Development Build에서 각 Provider 로그인 및 계정 연결·해제가 성공하고, 이메일 인증·재설정 메일을 수신하며 세션이 기존 Bearer 구조로 동작함.
- **테스트:** 기존 이메일 로그인 회귀, Mock 기반 오류·nonce·state 검증, 공급자 Sandbox 계정 수동 검증, 토큰 저장·로그아웃·세션 폐기.

### Phase O — RevenueCat Sandbox 앱 구매

- **목표:** 현재 서버 샌드박스 webhook 경로를 실제 Expo Sandbox 구매와 연결한다.
- **작업:** Expo 상품 조회·구매·복원·App User ID 동기화, 올바른 상품 ID 설정, 샌드박스 webhook 전달, 지급 상태/복원 동작 점검.
- **선행 조건:** Phase M의 검토 이벤트 처리, RevenueCat 프로젝트와 App Store/Google Play Sandbox 상품 설정, Phase N의 로그인 식별자 생명주기.
- **완료 기준:** iOS 및 Android Sandbox에서 구매가 서버 webhook 검증 이후 한 번만 코인을 지급하고, 복원·재전송으로 중복 지급되지 않음. 운영 결제는 계속 비활성화.
- **테스트:** 상품 미등록/사용자 불일치, 중복 이벤트·거래, 환불·취소, 오프라인/재시도, iOS·Android 실 Sandbox 구매.

### Phase P — 알람·기록 서버 동기화

- **목표:** 로컬 알람을 서버 데이터와 동기화하고 알람 기록 API를 완성한다.
- **작업:** AlarmHistory 소유권 검증 CRUD/조회, Expo Alarm API 연결, 로컬 데이터의 초기 업로드·중복 제거, 다중 기기 충돌 및 오프라인 정책 적용.
- **선행 조건:** 충돌 시 최신값/버전 처리와 알람 삭제 보존 정책 결정.
- **완료 기준:** 동일 사용자 알람이 기기 간 조회·수정되고, 풀이 완료 기록이 서버에 저장되며 다른 사용자 데이터 접근이 거부됨.
- **테스트:** CRUD·페이지네이션·소유권, 중복 기록, 재시도, 동시 업데이트, 로컬 기존 데이터 병합.

### Phase Q — Expo의 실제 AI 생성 연결 및 비용 한도

- **목표:** 앱에서 비동기 생성 job을 사용하고, 서버 전체 AI 사용량을 통제한다.
- **작업:** job 생성/상태/결과 앱 연결, 분산 사용자별 rate limit·비용 예산·관측 추가, OpenAI·Anthropic·Gemini Sandbox 호출 점검.
- **선행 조건:** 각 모델의 개발용 API 키와 비용 한도, 앱이 사용할 App API 주소.
- **완료 기준:** 실제 앱에서 비동기 생성·검증 결과를 받고, 실패/시간 초과 재시도가 중복 과금 없이 처리되며 설정된 사용량 한도를 넘지 않음.
- **테스트:** Mock 파이프라인, 각 Provider 오류·timeout, 잘못된 JSON, 검증 불일치·재생성, 부하/한도 초과, 제한된 실 API smoke test.

### Phase R — Vercel Staging 및 출시 게이트

- **목표:** 두 서버를 서로 분리된 Staging 프로젝트에 배포해 운영 전 조건을 검증한다.
- **작업:** 프로젝트 Root Directory·빌드·환경변수 설정, 별도 DB와 AI service token 연결, health/readiness·로그·알림 확인, CI에 테스트와 migration 검증 추가.
- **선행 조건:** Phase L 완료, Staging 전용 자격 증명 및 별도 RevenueCat Sandbox 설정.
- **완료 기준:** App API와 AI API가 독립 배포·호출되고, 실제 staging DB migration 및 인증된 서버 간 AI 요청이 성공하며 production 결제 설정은 차단됨.
- **테스트:** 빌드·타입 검사·테스트 자동화, 배포 후 health/OpenAPI, 인증·소유권, webhook sandbox, 환경변수 누락 시 안전 실패.

## 근거 파일 빠른 참조

- 서버 엔트리포인트 및 배포: [App API server.ts](apps/app-api/src/server.ts), [AI API server.ts](apps/ai-question-api/src/server.ts), [App API vercel.json](apps/app-api/vercel.json), [AI API vercel.json](apps/ai-question-api/vercel.json)
- DB와 migration: [App API schema](apps/app-api/src/db/schema), [Drizzle migrations](apps/app-api/drizzle), [DB 통합 테스트](apps/app-api/test/database-integration.test.js), [PostgreSQL 동시성 테스트](apps/app-api/test/revenuecat-postgres.test.js)
- 인증·이메일: [OIDC verifier](apps/app-api/src/modules/auth/oidc-verifier.ts), [Apple Provider](apps/app-api/src/modules/auth/apple-provider.ts), [Google Provider](apps/app-api/src/modules/auth/google-provider.ts), [Naver Provider](apps/app-api/src/modules/auth/naver-provider.ts), [email service](apps/app-api/src/modules/auth/email-service.ts)
- 결제·관리자: [RevenueCat webhook](apps/app-api/src/modules/payments/webhook.ts), [RevenueCat repository](apps/app-api/src/modules/payments/repository.ts), [refund admin](apps/app-api/src/modules/payments/refund-admin.ts), [product API](apps/app-api/src/modules/payments/products.ts)
- 앱 미연동 근거: [alarm store](expo_app/src/features/alarm/hooks/useAlarmStore.ts), [alarm history client](expo_app/src/features/alarm/api/history.ts), [dummy question client](expo_app/src/features/question/api/dummyQuestion.ts), [coin products client](expo_app/src/features/coin/api/products.ts), [purchase client](expo_app/src/features/coin/api/payments.ts)
- 설정·환경 안내: [App API environment example](apps/app-api/.env.example), [AI API environment example](apps/ai-question-api/.env.example), [apps README](apps/README.md)
