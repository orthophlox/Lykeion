# 현행 Supabase 의존성 조사

> 목적: 독립 백엔드를 설계하기 전에 현재 동작과 이전 대상 범위를 정확히 기록한다.
> 원칙: 이 문서는 조사 결과만 기록하며 운영 DB, 인증 설정, 배포 설정을 변경하지 않는다.

## 1. 현재 서비스 구조

| 위치 | 현재 역할 | 독립화 시 방향 |
|---|---|---|
| `web/src/data.js` | 브라우저에서 Supabase JS SDK로 테이블/RPC 직접 호출. DB 설정이 없으면 저장소 JSON으로 읽기 전용 동작 | 브라우저 직접 DB 접근 제거, 독립 API client로 교체. 정적 JSON fallback은 공개 읽기 경로로 유지/재검토 |
| `web/src/auth.js` | Supabase Auth의 Google OAuth 로그인·로그아웃 및 세션 사용 | 서버 측 OAuth callback과 세션 쿠키로 교체 |
| `supabase/schema.sql` | PostgreSQL 스키마, RLS, 함수/RPC, 권한 | PostgreSQL 표준 마이그레이션으로 재구성. RLS에 의존하던 권한 검사를 API에서 명시적으로 적용 |
| `pipeline/sync.py` | Supabase REST API로 작품·단락·AI 초벌·표기집·읽을거리 적재 및 번역/이력 export | 독립 DB 연결 또는 내부 API로 교체 |
| `pipeline/restore.py` | translations 백업을 검증한 뒤 Supabase REST API로 복원 | 새 PostgreSQL 대상의 복원 도구로 교체 |
| `.github/workflows/backup.yml` | 매일 DB의 번역/수정 이력을 저장소로 백업 | 새 DB 백업/검증/보관 방식으로 변경. 기존 백업은 이전 검증 전까지 유지 |
| `.github/workflows/load.yml` | 수동으로 원문과 저장소 자료를 DB에 적재 | 새 DB/API 대상으로 변경 |
| `.github/workflows/pages.yml` | Vite 빌드 및 GitHub Pages 배포. Supabase URL/anon key를 빌드 변수로 전달 | 기존 배포를 보존하며 별도 preview 배포를 먼저 추가 |

## 2. 현재 웹 앱의 데이터 접근 특성

- `data.js`는 `@supabase/supabase-js`의 `createClient`를 사용한다.
- DB가 연결되지 않으면 `web/public/data/`의 JSON을 사용해 읽기 전용 모드로 동작한다.
- DB 연결 시 브라우저가 `works`, `passages`, `revisions`, `comments`, `glossary`, `resources`, `work_info`, `author_info` 등 테이블을 직접 조회한다.
- 번역 저장, 검토, 역할 변경, 신고, 댓글, 작품 메타데이터 편집 등은 RPC를 통해 처리한다.
- 따라서 독립화는 단순히 DB 주소만 바꾸는 작업이 아니다. 프런트엔드 데이터 접근과 권한 경계를 API로 이동해야 한다.

## 3. 인증 및 권한에서 보존할 동작

- Google 로그인.
- 첫 로그인 사용자는 승인 대기(pending) 상태이며 읽기만 가능.
- editor는 번역/댓글 등 허용된 기여 기능 사용.
- reviewer는 기여 기능과 타인 번역 검토 사용.
- admin은 회원·권한·작품 정보·운영 기능 관리.
- 작성자 및 검토자의 공개 표시 이름은 수정 이력에 보존.
- 이메일은 공개 데이터 테이블에 저장하지 않음.
- 세션과 권한 검증은 서버 측에서 수행하고, DB 비밀키를 브라우저에 전달하지 않음.

## 4. 이전 대상 데이터

### 핵심 데이터
- 작품과 작품별 메타데이터
- 원문 단락 및 줄 번호/순서
- 번역 revision 전체와 현재 revision 연결
- revision 작성자, 검토자, AI 여부, 모델, 시각, 복원 출처
- 줄별 댓글·주석·번역안
- 표기집
- 국역본/읽을거리와 관련 댓글
- 작품별 절/목차 정보
- 화면 배치 및 사용자 설정
- 북마크, 신고 및 관리자 기록은 개인정보/운영 정책을 확인한 뒤 포함 여부를 결정

### 원문·대용량 파일
- `web/public/data/`에 있는 원문 JSON 및 AI 초벌
- gzip 형태 분석/사전 데이터
- 작품별 추가 자료

원문 파일은 향후 오브젝트 스토리지로 이동할 수 있지만, 먼저 파일별 checksum과 참조 키를 기록하고 이전 후 동일성을 검증한다.

## 5. 위험 요소와 설계 결정

1. **RPC가 많음:** 기존 기능의 권한과 트랜잭션 경계를 확인한 뒤 API endpoint로 나눈다. 모든 RPC를 한 번에 단순 변환하지 않는다.
2. **RLS에 권한이 숨어 있음:** 테이블별 SELECT/INSERT/UPDATE/DELETE 정책과 security definer 함수의 검사 로직을 조사해 API 테스트로 옮긴다.
3. **수정 이력 보존:** revision은 덮어쓰지 않고 append-only로 유지한다. 기존 ID와 사용자 매핑을 보존할 수 있는 이전 전략을 정한다.
4. **동시 편집:** 같은 단락을 동시에 저장할 때 나중 저장을 거절하는 기존 동작을 새 API에서도 유지한다.
5. **줄 나누기/합치기:** 사용자 편집으로 원문 구조가 달라진 작품은 저장소 원문과 DB 원문을 무조건 덮어쓰지 않는다.
6. **기존 백업:** 현재 `translations/` 백업 및 검증 도구를 새 DB 복원 검증이 끝날 때까지 유지한다.
7. **배포 전환:** GitHub Pages와 기존 Supabase는 신규 시스템이 검증되기 전에는 중단하지 않는다.

## 6. 다음 구현 순서

1. schema.sql의 테이블·함수·RLS 정책을 기계적으로 목록화한다.
2. 독립 API의 최소 골격과 health endpoint를 만든다.
3. PostgreSQL migration 기반과 개발용 환경변수 검증을 추가한다.
4. 읽기 API부터 구현하고 기존 정적 JSON과 결과를 비교한다.
5. 인증·쓰기·관리자 API를 순서대로 이전한다.
6. pipeline export/import와 데이터 검증을 구현한다.

## 7. 사용자 작업

현재 단계에서는 계정 가입, 카드 등록, DNS 변경, 기존 Supabase 설정 변경이 필요하지 않다. 실제 무료 DB 연결이 필요한 시점에 서비스 선택과 가입 절차를 한 단계씩 안내한다.
