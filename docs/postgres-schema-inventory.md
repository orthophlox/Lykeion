# PostgreSQL 스키마 구조 인벤토리

> 생성 기준: `supabase/schema.sql` (main, blob b139f2b9b7d2d30deda2cdb546d9ce496c5238aec2fd5f20bdf0f71d1467fe63)  
> 목적: Supabase 종속성을 제거하기 전에 데이터 구조와 보안 경계를 빠짐없이 검토하기 위한 정적 분석 문서입니다. **독립 PostgreSQL에서 바로 실행할 수 있는 마이그레이션 파일이 아닙니다.**

## 1. 추출 요약

- 명시적 `CREATE TABLE IF NOT EXISTS public.*`: 20개
- `ALTER TABLE public.*` 구문: 54개
- `ADD COLUMN` 구문: 27개 (CREATE TABLE 이후 추가되는 열 포함)
- 인덱스 정의: 10개
- 트리거 정의: 4개
- RLS 정책 정의: 12개
- 함수 정의(정규식으로 추출): 63개
- GRANT/REVOKE 구문: 164개

## 2. 테이블 및 초기 컬럼

### `public.profiles`

`id`, `display_name`, `is_admin`, `is_blocked`, `created_at`

### `public.works`

`slug`, `urn`, `lang`, `author`, `author_ko`, `title`, `title_ko`, `source_url`, `license`

### `public.passages`

`id`, `work_slug`, `ref`, `seq`, `text`, `current_revision_id`

### `public.revisions`

`id`, `passage_id`, `parent_id`, `body`, `notes`, `comment`, `author_id`, `is_ai`, `ai_model`, `created_at`

### `public.hidden_revisions`

`revision_id`, `body`, `notes`, `comment`

### `public.comments`

`id`, `passage_id`, `author_id`, `body`, `created_at`, `hidden_at`, `hidden_by`

### `public.glossary`

`id`, `lang`, `term`, `korean`, `note`, `updated_by`, `updated_at`

### `public.reports`

`id`, `passage_id`, `reporter_id`, `reason`, `created_at`, `resolved_at`, `resolved_by`

### `public.resources`

`id`, `work_slug`, `kind`, `grp`, `title`, `author`, `publisher`, `year`, `isbn`, `note`, `url`, `added_by`, `created_at`, `hidden_at`, `hidden_by`

### `public.resource_comments`

`id`, `resource_id`, `author_id`, `body`, `created_at`, `hidden_at`, `hidden_by`

### `public.layout`

`id`, `config`, `updated_at`

### `public.sections`

`id`, `work_slug`, `ref`, `title`

### `public.bookmarks`

`user_id`, `passage_id`, `memo`, `created_at`

### `public.work_requests`

`id`, `slug`, `repo`, `urn`, `lang`, `author`, `author_ko`, `title`, `title_ko`, `meter`, `status`, `message`, `created_at`

### `public.work_info`

`slug`, `about`, `cover`, `updated_at`

### `public.settings`

`id`, `promote_after`

### `public.role_permissions`

`role`, `perm`

### `public.line_edits`

`id`, `passage_id`, `action`, `other_ref`, `actor_id`, `created_at`

### `public.author_info`

`author`, `name_ko`, `position`

### `public.work_stats`

`slug`, `total`, `translated`, `edited`, `reviewed`, `last_at`, `first_empty`, `stale`


## 3. CREATE 이후 추가되는 컬럼

다음은 `ALTER TABLE ... ADD COLUMN`에서 정적으로 추출한 항목입니다. 같은 열이 조건부로 여러 번 등장할 수 있으므로 실제 최종 열 집합은 PostgreSQL 카탈로그와 대조해야 합니다.

- `passages.speaker`
- `passages.retired`
- `works.lines_edited`
- `passages.merged_into`
- `revisions.restored_from`
- `revisions.reviewed_by`
- `revisions.reviewed_at`
- `profiles.role`
- `revisions.hidden_at`
- `revisions.hidden_by`
- `comments.kind`
- `comments.source`
- `glossary.avoid`
- `revisions.author_name`
- `revisions.author_old`
- `revisions.reviewer_name`
- `comments.author_name`
- `comments.author_old`
- `resources.added_name`
- `resources.added_old`
- `resource_comments.author_name`
- `resource_comments.author_old`
- `profiles.auto_promote`
- `settings.perms_seeded`
- `work_info.title_ko`
- `work_info.tags`
- `work_info.position`

## 4. 인덱스

- `passages_order → passages`
- `revisions_reviewer → revisions`
- `revisions_passage → revisions`
- `revisions_author → revisions`
- `comments_passage → comments`
- `comments_author → comments`
- `reports_reporter → reports`
- `resources_adder → resources`
- `resource_comments_resource → resource_comments`
- `resource_comments_author → resource_comments`

## 5. 트리거

- `stats_insert → passages (after insert)`
- `stats_delete → passages (after delete)`
- `stats_update → passages (after update)`
- `stats_review → revisions (after update)`

## 6. RLS 정책

- `layout: public_read (SELECT)`
- `sections: public_read (SELECT)`
- `bookmarks: own_read (SELECT)`
- `resources: public_read (SELECT)`
- `resource_comments: public_read (SELECT)`
- `comments: public_read (SELECT)`
- `glossary: public_read (SELECT)`
- `work_info: public_read (SELECT)`
- `passages: public_read (SELECT)`
- `profiles: public_read (SELECT)`
- `author_info: public_read (SELECT)`
- `work_stats: public_read (SELECT)`

## 7. 함수 시그니처

- `name_key(p_name text) → text`
- `name_problem(p_name text, p_uid uuid, p_min int default 2) → text`
- `ensure_profile() → void`
- `save_translation(p_passage bigint, p_body text, p_notes text, p_comment text, p_base bigint) → bigint`
- `add_ai_draft(p_work text, p_ref text, p_body text, p_notes text, p_model text) → boolean`
- `add_ai_drafts(p_work text, p_drafts jsonb) → int`
- `is_admin() → boolean`
- `set_blocked(p_user uuid, p_blocked boolean) → void`
- `passed_lines(p_user uuid) → bigint`
- `can(p_perm text) → boolean`
- `list_permissions() → table (role text, perm text)`
- `set_permission(p_role text, p_perm text, p_on boolean) → void`
- `my_status() → jsonb`
- `set_display_name(p_name text) → text`
- `delete_account() → void`
- `list_members() → table (id uuid, display_name text, email text, role text, is_admin boolean, is_blocked boolean, edits bigint, passed bigint)`
- `set_role(p_user uuid, p_role text) → void`
- `set_admin(p_user uuid, p_admin boolean) → void`
- `auto_promote(p_user uuid) → void`
- `get_promotion() → int`
- `save_promotion(p_after int) → int`
- `save_work_about(p_work text, p_about text) → void`
- `save_work_cover(p_work text, p_cover text) → void`
- `set_reviewed(p_revision bigint, p_reviewed boolean) → void`
- `add_comment(p_passage bigint, p_body text, p_kind text default 'talk', p_source text default '') → bigint`
- `hide_comment(p_id bigint) → void`
- `save_layout(p_config jsonb) → void`
- `save_glossary(p_lang text, p_term text, p_korean text, p_note text, p_avoid text default '') → void`
- `delete_glossary(p_id bigint) → void`
- `rollback_user(p_user uuid, p_dry_run boolean default true) → jsonb`
- `adopt_proposal(p_id bigint, p_base bigint) → bigint`
- `list_line_edits(p_work text) → table (ref text, action text, other_ref text, name text, at timestamptz)`
- `split_line(p_passage bigint, p_head text) → text`
- `merge_line(p_passage bigint) → void`
- `hide_revision(p_revision bigint, p_hidden boolean) → int`
- `report_line(p_passage bigint, p_reason text) → void`
- `list_reports() → table (id bigint, work_slug text, ref text, reporter text, reason text, created_at timestamptz)`
- `resolve_report(p_id bigint) → void`
- `my_activity() → table (kind text, work_slug text, ref text, actor text, body text, at timestamptz)`
- `restore_history(p_work text, p_ref text, p_revisions jsonb, p_current bigint, p_comments jsonb) → boolean`
- `restored_authors() → table (old_id uuid, name text, items bigint)`
- `link_restored(p_old uuid, p_user uuid) → void`
- `save_section(p_work text, p_ref text, p_title text) → void`
- `set_bookmark(p_passage bigint, p_on boolean, p_memo text default '') → void`
- `my_lines() → table (work_slug text, ref text, state text, body text, at timestamptz)`
- `badges() → jsonb`
- `add_work_request(p_slug text, p_repo text, p_urn text, p_lang text, p_author text, p_author_ko text, p_title text, p_title_ko text, p_meter boolean default false) → void`
- `list_work_requests() → setof public.work_requests`
- `delete_work_request(p_id bigint) → void`
- `require_editor() → uuid`
- `add_resource(p_work text, p_kind text, p_grp text, p_title text, p_author text, p_publisher text, p_year text, p_isbn text, p_note text, p_url text) → bigint`
- `add_resource_comment(p_resource bigint, p_body text) → bigint`
- `hide_resource(p_id bigint) → void`
- `hide_resource_comment(p_id bigint) → void`
- `save_work_meta(p_work text, p_title_ko text, p_tags text[]) → void`
- `save_author_name(p_author text, p_name_ko text) → void`
- `set_author_order(p_authors text[]) → void`
- `set_work_order(p_works text[]) → void`
- `mark_stats_lines() → trigger`
- `mark_stats_moved() → trigger`
- `mark_stats_revisions() → trigger`
- `refresh_work_stats(p_limit int) → int`
- `work_progress_all() → setof public.work_stats`

## 8. 이전 시 반드시 분리해야 하는 Supabase 종속성

1. **인증 주체**: `auth.users`, `auth.identities`, `auth.uid()`는 Supabase Auth 전용입니다. 독립 Auth의 사용자/세션 모델과 UUID 매핑 및 탈퇴 정책을 먼저 설계해야 합니다.
2. **RLS 정책**: `auth.uid()`를 직접 참조하는 정책은 그대로 실행할 수 없습니다. API에서 사용자 컨텍스트를 검증하거나 PostgreSQL 세션 변수 기반의 안전한 정책으로 재설계해야 합니다.
3. **역할과 권한**: `anon`, `authenticated`, `service_role` 역할 및 함수별 GRANT/REVOKE를 독립 DB의 최소 권한 역할로 재구성해야 합니다.
4. **Security definer**: 함수 소유자, `search_path`, 호출자 권한, 내부 권한 검사를 각각 검토해야 합니다. 함수 본문을 그대로 옮기면 안 됩니다.
5. **Auth 트리거**: `auth.users`에 연결된 가입 트리거는 독립 Auth의 사용자 생성 이벤트/트랜잭션 흐름으로 대체해야 합니다.
6. **확장/내장 기능**: `normalize`, 정규식, JSONB, 배열, identity, transition tables 등 PostgreSQL 기능의 버전/확장 의존성을 점검해야 합니다.

## 9. 데이터 무결성 및 보존 위험

- `revisions`는 append-only 이력으로 취급합니다. 현재 판 포인터 `passages.current_revision_id`, 부모 판, 복원 출처, 검토자/검토 시각의 관계를 보존해야 합니다.
- 숨김 판의 원문은 `hidden_revisions`에 별도 보관됩니다. 공개 API 응답, 백업, 로그에서 비공개 본문이 노출되지 않도록 별도 권한이 필요합니다.
- `passages.retired` 및 `merged_into`는 줄 이동/병합 이력과 참조 호환성에 관여합니다. 단순 삭제·재번호화 금지.
- `bookmarks`는 개인 데이터이며 현재 공개 저장소 백업 범위에서 제외됩니다. 계정 이전 및 개인정보 보존/삭제 정책을 별도 결정해야 합니다.
- `reports`, `work_requests`, 관리자 설정 및 사용자별 자료는 권한과 백업 범위를 따로 확인해야 합니다.
- `work_stats`는 파생 집계이며 원본 `passages`/`revisions`와 재계산 일관성을 검증해야 합니다.

## 10. 권장 마이그레이션 설계 순서

1. 이 문서의 정적 목록을 실제 테스트 DB의 `pg_catalog` / `information_schema` 결과와 대조합니다.
2. 각 테이블에 대해 PK, UNIQUE, CHECK, FK, ON DELETE, DEFAULT, IDENTITY를 완전한 DDL 단위로 추출합니다.
3. 인덱스와 트리거 함수의 본문, 실행 순서 및 transition table 요구사항을 검증합니다.
4. RLS 정책 및 함수 권한을 사용자 역할별 접근 매트릭스로 변환합니다.
5. Supabase Auth 참조를 독립 Auth 모델로 치환하고, 계정 UUID 매핑·탈퇴·복원 규칙을 확정합니다.
6. 데이터 이관 도구에 dry-run, row count, checksum, FK 검증, rollback 계획을 추가합니다.
7. 운영 데이터 사본에서 전체 리허설을 통과한 뒤에만 실제 전환 계획을 승인합니다.

## 11. 분석 한계

이 문서는 SQL 텍스트의 정적 패턴 분석 결과입니다. 조건부 DDL, 동적 SQL, DO 블록, 여러 줄 제약조건, 함수 본문 안의 DDL 및 복잡한 권한 구문은 누락되거나 중복 집계될 수 있습니다. 특히 **정확한 최종 스키마를 보장하지 않습니다.** 다음 단계에서 PostgreSQL parser 또는 테스트 DB 카탈로그를 이용해 검증해야 합니다.
