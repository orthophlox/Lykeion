# Ex ArchivO 독립 인프라 계획 — 웹 배포 분리

## 확정된 방향

**Supabase를 계속 사용한다.** PostgreSQL, Supabase Auth, RPC/RLS, Storage와 운영 데이터를 다른 서비스로 옮기지 않는다. GitHub는 소스 관리 및 CI에 사용하고, 웹사이트 호스팅만 GitHub Pages에서 별도 Cloudflare Workers 정적 자산 배포로 분리하는 것을 준비한다.

최종 서비스 도메인은 사용자가 확정한 **https://exarchivo.com** (루트 도메인)이다. 기존 블로그를 교체할 계획이지만, 블로그 백업·DNS 기록 보존·미리보기 검증 및 별도 전환 승인 전에는 기존 블로그를 중단하지 않는다.

## 두 개발 트랙

1. **기능 개선:** 기존 Supabase 기반 사용자·관리자 화면의 편의성, 학술적인 디자인, 접근성, 안정성과 테스트를 개선한다.
2. **웹 배포 분리:** 기존 Vite 앱의 빌드 산출물을 Cloudflare 후보 환경에서 실행할 수 있는 구성과 검증 절차를 준비한다.

독립 API 및 별도 PostgreSQL 서버, 별도 인증, 데이터 이전, 별도 스토리지 도입은 현재 추진하지 않는다. 이전에 작성된 [PostgreSQL 이전 기반](postgresql-migration-foundation.md), [DB 인벤토리](postgres-schema-inventory.md) 및 api/ 실험은 향후 결정에 대비한 기록으로 보존하지만 운영에 연결하거나 추가 이전 작업을 진행하지 않는다.

## 목표 구성

| 영역 | 현재 | 분리 후 후보 |
| --- | --- | --- |
| 소스·배치·CI | GitHub / GitHub Actions | 유지 |
| 프런트엔드 | Vite / GitHub Pages | Vite / Cloudflare Workers 정적 자산 |
| 데이터베이스 | Supabase PostgreSQL | 유지 |
| 인증·권한 | Supabase Auth / RLS / RPC | 유지 |
| 파일 저장 | 기존 Supabase 및 정적 배포 자료 | 유지 |

## 단계별 작업

- [x] 현행 GitHub Pages 빌드와 Supabase 의존성 파악.
- [x] Cloudflare 후보 정적 사이트 설정 및 독립 사전검사 도구 작성.
- [ ] 실제 배포 산출물 전체(사전·형태 분석 포함)의 파일 수, 파일 크기, 접근 경로 검증.
- [ ] 로컬 Workers 미리보기에서 정적 파일·페이지·404·보안 헤더·로그인 동등성 확인.
- [ ] 사용자 승인 후 별도 Workers 미리보기 사이트 배포, 필요한 Supabase 리다이렉트 URL만 추가 승인.
- [ ] 무료 한도와 운영 비용, 실제 로그인·연구 기능·관리자 기능의 종합 검증.
- [ ] 별도 승인 후 트래픽/도메인 전환. 안정화까지 GitHub Pages를 보존하고 되돌리기 절차 유지.

구체적인 검증은 [Cloudflare 웹 배포 준비 문서](cloudflare-web-deployment.md)를 따른다.

## 운영 원칙

- 기존 GitHub Pages 배포와 Supabase 설정, 기존 계정, 운영 데이터는 변경하거나 종료하지 않는다.
- 운영 데이터 복제, 새 DB·스토리지·인증 서비스 도입을 하지 않는다.
- 비밀값(특히 service role key, DB URL, OAuth 비밀값)을 빌드 또는 저장소에 넣지 않는다.
- Cloudflare 가입, 실제 배포, OAuth 설정 변경, DNS 변경, 유료 플랜은 각각 사용자의 사전 승인 후 진행한다.
- 별도 AI 코드 리뷰 및 번역 검토 자동화를 도입하지 않는다. 기존 사이트의 사용자가 수행하는 검토 기능은 유지한다.

## 완료 기준

전체 빌드가 후보 호스팅의 한도를 충족하고, 기존과 동일한 Supabase 연결·공개 자료·인증·권한·주요 사용자 및 관리자 기능이 검증되며, 전환과 롤백 계획이 확인되어야 한다. 그 후에도 명시적 승인 없이 운영 배포를 전환하지 않는다.
