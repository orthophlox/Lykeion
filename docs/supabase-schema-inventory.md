# Supabase 스키마 객체 인벤토리

> 조사 대상: `supabase/schema.sql` (현재 `main` 기준)
> 목적: 독립 PostgreSQL migration을 설계할 때 누락되는 DB 객체가 없도록 기준 목록을 고정한다.
> 이 문서는 목록화만 수행하며 운영 DB를 변경하지 않는다.

## 요약

| 객체 | 확인 개수 |
|---|---:|
| 테이블 | 20 |
| 뷰 | 3 |
| 함수 | 67 |
| 명시적 인덱스 | 10 |
| RLS 정책 생성문 | 12 |
| 트리거 생성문 | 4 |

## 테이블 (20)

- `profiles`
- `works`
- `passages`
- `revisions`
- `hidden_revisions`
- `comments`
- `glossary`
- `reports`
- `resources`
- `resource_comments`
- `layout`
- `sections`
- `bookmarks`
- `work_requests`
- `work_info`
- `settings`
- `role_permissions`
- `line_edits`
- `author_info`
- `work_stats`

## 뷰 (3)

- `work_progress`
- `moved_lines`
- `work_contributors`

## 함수 (67)

### 사용자·인증·권한
- `name_key`, `name_problem`, `ensure_profile`
- `is_admin`, `can`, `list_permissions`, `set_permission`
- `my_status`, `set_display_name`, `delete_account`
- `list_members`, `set_role`, `set_admin`, `set_blocked`
- `passed_lines`, `auto_promote`, `get_promotion`, `save_promotion`
- `require_editor`

### 번역·검토·이력
- `save_translation`, `add_ai_draft`, `add_ai_drafts`
- `set_reviewed`, `rollback_user`, `adopt_proposal`
- `hide_revision`, `restore_history`, `restored_authors`, `link_restored`
- `my_activity`, `my_lines`

### 토론·표기·신고
- `add_comment`, `hide_comment`
- `save_glossary`, `delete_glossary`
- `report_line`, `list_reports`, `resolve_report`

### 작품·목차·자료
- `save_work_about`, `save_work_cover`, `save_layout`
- `save_section`, `add_work_request`, `list_work_requests`, `delete_work_request`
- `add_resource`, `add_resource_comment`, `hide_resource`, `hide_resource_comment`
- `save_work_meta`, `save_author_name`, `set_author_order`, `set_work_order`

### 줄 구조·통계
- `list_line_edits`, `split_line`, `merge_line`
- `mark_stats_lines`, `mark_stats_moved`, `mark_stats_revisions`
- `refresh_work_stats`, `work_progress_all`
- `badges`

## 명시적 인덱스 (10)

- `passages_order`
- `revisions_reviewer`
- `revisions_passage`
- `revisions_author`
- `comments_passage`
- `comments_author`
- `reports_reporter`
- `resources_adder`
- `resource_comments_resource`
- `resource_comments_author`

## RLS 정책 생성문 (12)

- `layout.public_read`
- `sections.public_read`
- `bookmarks.own_read`
- `resources.public_read`
- `resource_comments.public_read`
- `comments.public_read`
- `glossary.public_read`
- `work_info.public_read`
- `passages.public_read`
- `profiles.public_read`
- `author_info.public_read`
- `work_stats.public_read`

주의: 정책 생성문 개수는 전체 RLS 활성화 테이블 개수나 모든 권한 규칙의 개수와 같지 않다. 실제 권한은 `GRANT/REVOKE`, 정책, security definer 함수의 검사를 함께 분석해야 한다.

## 트리거 생성문 (4)

- `stats_insert`
- `stats_delete`
- `stats_update`
- `stats_review`

## 이전 시 특별 검토 대상

1. `profiles`는 Supabase Auth 사용자 UUID를 참조하므로 독립 OAuth subject와 별도 매핑해야 한다.
2. `save_translation` 및 revision 관련 함수는 append-only 이력과 동시 편집 충돌 검사를 함께 구현한다.
3. `split_line` / `merge_line`은 passage ID, 순서, retired 상태, comments, reports, bookmarks, sections 및 line edit 이력을 함께 변경한다.
4. 숨긴 revision의 본문은 `hidden_revisions`에 별도 보관되므로 일반 revision export만으로는 데이터 이전이 완전하지 않다.
5. `work_progress`, `moved_lines`, `work_contributors`는 뷰이며, 신규 DB에서 동일한 결과와 노출 범위를 검증해야 한다.
6. `work_stats`와 관련 트리거/함수는 통계 일관성을 보장하므로 쓰기 API 이전 전에 동작을 테스트해야 한다.
7. 모든 함수의 실행 권한은 스키마 하단의 명시적 `REVOKE/GRANT` 구문과 함께 조사해야 한다.

## 다음 검증

- 함수별 인자·반환 타입·security definer 여부·실행 권한 표 작성
- 테이블별 FK, UNIQUE, CHECK, DEFAULT 및 cascade 동작 목록화
- RLS 정책과 함수 내부 역할 검사를 endpoint별 테스트로 변환
- 기존 schema test의 보호 대상과 신규 migration 테스트를 연결
