# 독립 PostgreSQL 이전 기반

## 목적과 범위

독립 API가 사용할 PostgreSQL 연결 설정의 검증 규칙과 스키마 이전 원칙을 정의한다. 이 단계에서는 DB 연결, 외부 서비스 가입, 운영 데이터 복사, 스키마 적용을 수행하지 않는다.

## 연결 설정

- 환경 변수 이름은 `DATABASE_URL`로 통일한다.
- `postgres://`와 `postgresql://`만 허용한다.
- 호스트, 사용자, 비밀번호, 데이터베이스 이름이 모두 있어야 한다.
- 환경 변수가 없는 경우는 개발 초기의 DB 미연결 모드로 취급한다.
- 값이 존재하지만 잘못된 경우에는 시작 단계에서 오류를 내야 한다(fail closed).
- 연결 문자열은 비밀값이다. 로그, 오류 응답, health 응답, 테스트 출력에 포함하지 않는다.
- 실제 DB 연결을 추가할 때는 공급자가 요구하는 TLS 설정을 검증하고, 인증서 검증을 끄는 옵션을 기본값으로 두지 않는다.

현재 구현은 설정값을 검증할 뿐, 연결하거나 쿼리를 실행하지 않는다.

## 스키마 이전 원칙

기존 `supabase/schema.sql`은 독립 PostgreSQL에 그대로 실행할 수 있는 마이그레이션 파일이 아니다. 다음 Supabase 전용 요소를 별도로 재설계해야 한다.

- `auth.users`, `auth.identities`, `auth.uid()` 등 Supabase Auth 참조
- `anon`, `authenticated`, `service_role` 역할과 권한 부여
- 브라우저 요청의 JWT claim에 의존하는 RLS 정책
- `security definer` 함수 안의 사용자·역할 확인
- Supabase RPC를 통해 수행하던 트랜잭션 경계

독립 API에서는 인증된 세션에서 얻은 사용자 ID를 신뢰 가능한 서버 코드가 전달하고, 각 쓰기 작업이 역할과 차단 상태를 검증하도록 한다. 브라우저에는 DB 접속 문자열이나 DB 자격 증명을 제공하지 않는다.

## 보존해야 할 데이터와 불변 조건

- 작품과 단락의 기존 식별자 및 순서
- 모든 번역 revision의 ID, 부모 관계, 작성자·검토자 표시, AI 메타데이터, 생성 시각
- 단락의 현재 revision 연결
- 댓글·주석·번역안과 숨김 상태
- 표기집, 작품 목차, 작품 설명 및 표지
- 줄 나누기·합치기 기록과 retired/moved line 관계
- 북마크 및 개인 메모는 사용자 계정 매핑과 개인정보 정책을 확인한 후 이전
- 신고·관리자 운영 기록은 접근 범위를 유지하고 별도 검증

revision은 append-only로 유지한다. 데이터 이전 과정에서 ID를 새로 발급하거나 과거 판을 합쳐서는 안 된다. 기존 계정 UUID와 신규 OAuth subject의 매핑은 명시적인 매핑 테이블로 관리한다. 기존 스키마는 탈퇴 시 이력을 보존하기 위해 `profiles`의 `auth.users` 외래 키를 제거한 상태다.

## 마이그레이션 도구 설계

향후 마이그레이션은 다음 특성을 가져야 한다.

1. 순번이 붙은 SQL 파일을 사용하고, 적용 이력을 별도 `schema_migrations` 테이블에 기록한다.
2. 각 migration은 checksum을 저장해 이미 적용된 파일이 수정되면 실행을 중단한다.
3. PostgreSQL 트랜잭션 안에서 적용할 수 있는 migration은 원자적으로 실행한다.
4. 실행 전에 대상 DB와 현재 migration 상태를 출력하되 비밀값은 절대 출력하지 않는다.
5. 기본 실행은 dry-run 또는 staging 전용으로 시작하며, production 적용은 별도 승인 전까지 금지한다.
6. 데이터 이전은 schema migration과 분리한다. export, import, row count, FK 무결성, checksum 비교 결과를 기록한다.
7. 재실행과 중단 후 재개 동작을 테스트한다.

## 단계별 진행

1. [기존 스키마 인벤토리](postgres-schema-inventory.md)를 기준으로 실제 PostgreSQL 카탈로그와 대조한다.
2. Supabase 인증과 RLS에 의존하지 않는 독립 스키마 migration을 작성한다.
3. 로컬 PostgreSQL에서 빈 DB 생성부터 migration 재실행까지 검증한다.
4. staging DB에 익명화/복제 데이터를 적재하고 ID·참조·revision chain을 검증한다.
5. 기존 웹과 신규 API를 병행해 읽기 결과를 비교한다.
6. 증분 이전과 rollback 절차를 검증한 뒤에만 전환 계획을 수립한다.

## 안전성

이 문서와 설정 검증 코드는 기존 Supabase, GitHub Pages, 운영 DB, 사용자 데이터에 변경을 가하지 않는다. DB 공급자 선택과 계정 연결은 무료 개발 환경의 한도와 TLS/백업 정책을 확인한 뒤 진행한다.
