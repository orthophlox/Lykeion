# Supabase 함수 권한 및 API 이전 인벤토리

> 원본: `supabase/schema.sql` on main  
> 목적: 독립 API로 옮길 때 RPC 계약과 서버 측 권한 검사를 누락하지 않도록 함수별 계약을 고정한다.  
> 이 문서는 정적 SQL 분석 결과이며 운영 DB에 접속하거나 변경하지 않는다.

## 분석 요약

- 함수 정의 추출: 63개
- SECURITY DEFINER 함수는 브라우저 호출을 그대로 허용하지 않고, API의 인증 사용자·역할 검사를 재설계해야 한다.
- 함수의 EXECUTE 권한은 함수 정의와 별도 GRANT/REVOKE 문장을 함께 검토해야 한다.
- 반환 타입이 `setof`, `table`, `trigger`인 함수는 API 응답 모델 및 내부 DB 작업으로 분류한다.
- 아래 권한 줄은 원문 SQL의 명시적 구문을 기준으로 추출했다. 복잡한 다중 함수 권한 구문은 수동 검토 대상으로 남긴다.

## 함수별 계약

1. `name_key(p_name text)` → `text`  
   - 언어: sql; SECURITY DEFINER: 아니요; search_path: `''`  
   - 실행 권한: revoke execute on function public.name_key(text) from public, anon, authenticated;
2. `name_problem(p_name text, p_uid uuid, p_min int default 2)` → `text`  
   - 언어: sql; SECURITY DEFINER: 아니요; search_path: `''`  
   - 실행 권한: revoke execute on function public.name_problem(text, uuid, int) from public, anon, authenticated;
3. `ensure_profile()` → `void`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.ensure_profile() from public, anon; / grant execute on function public.ensure_profile() to authenticated;
4. `save_translation(p_passage bigint, p_body text, p_notes text, p_comment text, p_base bigint)` → `bigint`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.save_translation(bigint, text, text, text, bigint) from public, anon; / grant execute on function public.save_translation(bigint, text, text, text, bigint) to authenticated;
5. `add_ai_draft(p_work text, p_ref text, p_body text, p_notes text, p_model text)` → `boolean`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.add_ai_draft(text, text, text, text, text) from public, anon, authenticated; / grant execute on function public.add_ai_draft(text, text, text, text, text) to service_role;
6. `add_ai_drafts(p_work text, p_drafts jsonb)` → `int`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.add_ai_drafts(text, jsonb) from public, anon, authenticated; / grant execute on function public.add_ai_drafts(text, jsonb) to service_role;
7. `is_admin()` → `boolean`  
   - 언어: sql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.is_admin() from public, anon; / grant execute on function public.is_admin() to authenticated;
8. `set_blocked(p_user uuid, p_blocked boolean)` → `void`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.set_blocked(uuid, boolean) from public, anon; / grant execute on function public.set_blocked(uuid, boolean) to authenticated;
9. `passed_lines(p_user uuid)` → `bigint`  
   - 언어: sql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.passed_lines(uuid) from public, anon, authenticated;
10. `can(p_perm text)` → `boolean`  
   - 언어: sql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.can(text) from public, anon, authenticated;
11. `list_permissions()` → `table (role text, perm text)`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.list_permissions() from public, anon; / grant execute on function public.list_permissions() to authenticated;
12. `set_permission(p_role text, p_perm text, p_on boolean)` → `void`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.set_permission(text, text, boolean) from public, anon; / grant execute on function public.set_permission(text, text, boolean) to authenticated;
13. `my_status()` → `jsonb`  
   - 언어: sql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.my_status() from public, anon; / grant execute on function public.my_status() to authenticated;
14. `set_display_name(p_name text)` → `text`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.set_display_name(text) from public, anon; / grant execute on function public.set_display_name(text) to authenticated;
15. `delete_account()` → `void`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.delete_account() from public, anon; / grant execute on function public.delete_account() to authenticated;
16. `list_members()` → `table (id uuid, display_name text, email text, role text, is_admin boolean, is_blocked boolean, edits bigint, passed bigint)`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.list_members() from public, anon; / grant execute on function public.list_members() to authenticated;
17. `set_role(p_user uuid, p_role text)` → `void`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.set_role(uuid, text) from public, anon; / grant execute on function public.set_role(uuid, text) to authenticated;
18. `set_admin(p_user uuid, p_admin boolean)` → `void`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.set_admin(uuid, boolean) from public, anon; / grant execute on function public.set_admin(uuid, boolean) to authenticated;
19. `auto_promote(p_user uuid)` → `void`  
   - 언어: sql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.auto_promote(uuid) from public, anon, authenticated;
20. `get_promotion()` → `int`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.get_promotion() from public, anon; / grant execute on function public.get_promotion() to authenticated;
21. `save_promotion(p_after int)` → `int`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.save_promotion(int) from public, anon; / grant execute on function public.save_promotion(int) to authenticated;
22. `save_work_about(p_work text, p_about text)` → `void`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.save_work_about(text, text) from public, anon; / grant execute on function public.save_work_about(text, text) to authenticated;
23. `save_work_cover(p_work text, p_cover text)` → `void`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.save_work_cover(text, text) from public, anon; / grant execute on function public.save_work_cover(text, text) to authenticated;
24. `set_reviewed(p_revision bigint, p_reviewed boolean)` → `void`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.set_reviewed(bigint, boolean) from public, anon; / grant execute on function public.set_reviewed(bigint, boolean) to authenticated;
25. `add_comment(p_passage bigint, p_body text, p_kind text default 'talk', p_source text default '')` → `bigint`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.add_comment(bigint, text, text, text) from public, anon; / grant execute on function public.add_comment(bigint, text, text, text) to authenticated;
26. `hide_comment(p_id bigint)` → `void`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.hide_comment(bigint) from public, anon; / grant execute on function public.hide_comment(bigint) to authenticated;
27. `save_layout(p_config jsonb)` → `void`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.save_layout(jsonb) from public, anon; / grant execute on function public.save_layout(jsonb) to authenticated;
28. `save_glossary(p_lang text, p_term text, p_korean text, p_note text, p_avoid text default '')` → `void`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.save_glossary(text, text, text, text, text) from public, anon; / grant execute on function public.save_glossary(text, text, text, text, text) to authenticated;
29. `delete_glossary(p_id bigint)` → `void`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.delete_glossary(bigint) from public, anon; / grant execute on function public.delete_glossary(bigint) to authenticated;
30. `rollback_user(p_user uuid, p_dry_run boolean default true)` → `jsonb`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.rollback_user(uuid, boolean) from public, anon; / grant execute on function public.rollback_user(uuid, boolean) to authenticated;
31. `adopt_proposal(p_id bigint, p_base bigint)` → `bigint`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.adopt_proposal(bigint, bigint) from public, anon; / grant execute on function public.adopt_proposal(bigint, bigint) to authenticated;
32. `list_line_edits(p_work text)` → `table (ref text, action text, other_ref text, name text, at timestamptz)`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.list_line_edits(text) from public, anon; / grant execute on function public.list_line_edits(text) to authenticated;
33. `split_line(p_passage bigint, p_head text)` → `text`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.split_line(bigint, text) from public, anon; / grant execute on function public.split_line(bigint, text) to authenticated;
34. `merge_line(p_passage bigint)` → `void`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.merge_line(bigint) from public, anon; / grant execute on function public.merge_line(bigint) to authenticated;
35. `hide_revision(p_revision bigint, p_hidden boolean)` → `int`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.hide_revision(bigint, boolean) from public, anon; / grant execute on function public.hide_revision(bigint, boolean) to authenticated;
36. `report_line(p_passage bigint, p_reason text)` → `void`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.report_line(bigint, text) from public, anon; / grant execute on function public.report_line(bigint, text) to authenticated;
37. `list_reports()` → `table (id bigint, work_slug text, ref text, reporter text, reason text, created_at timestamptz)`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.list_reports() from public, anon; / grant execute on function public.list_reports() to authenticated;
38. `resolve_report(p_id bigint)` → `void`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.resolve_report(bigint) from public, anon; / grant execute on function public.resolve_report(bigint) to authenticated;
39. `my_activity()` → `table (kind text, work_slug text, ref text, actor text, body text, at timestamptz)`  
   - 언어: sql; SECURITY DEFINER: 아니요; search_path: `''`  
   - 실행 권한: revoke execute on function public.my_activity() from public, anon; / grant execute on function public.my_activity() to authenticated;
40. `restore_history(p_work text, p_ref text, p_revisions jsonb, p_current bigint, p_comments jsonb)` → `boolean`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.restore_history(text, text, jsonb, bigint, jsonb) from public, anon, authenticated; / grant execute on function public.restore_history(text, text, jsonb, bigint, jsonb) to service_role;
41. `restored_authors()` → `table (old_id uuid, name text, items bigint)`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.restored_authors() from public, anon; / grant execute on function public.restored_authors() to authenticated;
42. `link_restored(p_old uuid, p_user uuid)` → `void`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.link_restored(uuid, uuid) from public, anon; / grant execute on function public.link_restored(uuid, uuid) to authenticated;
43. `save_section(p_work text, p_ref text, p_title text)` → `void`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.save_section(text, text, text) from public, anon; / grant execute on function public.save_section(text, text, text) to authenticated;
44. `set_bookmark(p_passage bigint, p_on boolean, p_memo text default '')` → `void`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.set_bookmark(bigint, boolean, text) from public, anon; / grant execute on function public.set_bookmark(bigint, boolean, text) to authenticated;
45. `my_lines()` → `table (work_slug text, ref text, state text, body text, at timestamptz)`  
   - 언어: sql; SECURITY DEFINER: 아니요; search_path: `''`  
   - 실행 권한: revoke execute on function public.my_lines() from public, anon; / grant execute on function public.my_lines() to authenticated;
46. `badges()` → `jsonb`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.badges() from public, anon; / grant execute on function public.badges() to authenticated;
47. `add_work_request(p_slug text, p_repo text, p_urn text, p_lang text, p_author text, p_author_ko text, p_title text, p_title_ko text, p_meter boolean default false)` → `void`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.add_work_request(text, text, text, text, text, text, text, text, boolean) from public, anon; / grant execute on function public.add_work_request(text, text, text, text, text, text, text, text, boolean) to authenticated;
48. `list_work_requests()` → `setof public.work_requests`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.list_work_requests() from public, anon; / grant execute on function public.list_work_requests() to authenticated;
49. `delete_work_request(p_id bigint)` → `void`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.delete_work_request(bigint) from public, anon; / grant execute on function public.delete_work_request(bigint) to authenticated;
50. `require_editor()` → `uuid`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.require_editor() from public, anon, authenticated;
51. `add_resource(p_work text, p_kind text, p_grp text, p_title text, p_author text, p_publisher text, p_year text, p_isbn text, p_note text, p_url text)` → `bigint`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.add_resource(text, text, text, text, text, text, text, text, text, text) from public, anon; / grant execute on function public.add_resource(text, text, text, text, text, text, text, text, text, text) to authenticated;
52. `add_resource_comment(p_resource bigint, p_body text)` → `bigint`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.add_resource_comment(bigint, text) from public, anon; / grant execute on function public.add_resource_comment(bigint, text) to authenticated;
53. `hide_resource(p_id bigint)` → `void`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.hide_resource(bigint) from public, anon; / grant execute on function public.hide_resource(bigint) to authenticated;
54. `hide_resource_comment(p_id bigint)` → `void`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.hide_resource_comment(bigint) from public, anon; / grant execute on function public.hide_resource_comment(bigint) to authenticated;
55. `save_work_meta(p_work text, p_title_ko text, p_tags text[])` → `void`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.save_work_meta(text, text, text[]) from public, anon; / grant execute on function public.save_work_meta(text, text, text[]) to authenticated;
56. `save_author_name(p_author text, p_name_ko text)` → `void`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.save_author_name(text, text) from public, anon; / grant execute on function public.save_author_name(text, text) to authenticated;
57. `set_author_order(p_authors text[])` → `void`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.set_author_order(text[]) from public, anon; / grant execute on function public.set_author_order(text[]) to authenticated;
58. `set_work_order(p_works text[])` → `void`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.set_work_order(text[]) from public, anon; / grant execute on function public.set_work_order(text[]) to authenticated;
59. `mark_stats_lines()` → `trigger`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.mark_stats_lines() from public, anon, authenticated;
60. `mark_stats_moved()` → `trigger`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.mark_stats_moved() from public, anon, authenticated;
61. `mark_stats_revisions()` → `trigger`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.mark_stats_revisions() from public, anon, authenticated;
62. `refresh_work_stats(p_limit int)` → `int`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.refresh_work_stats(int) from public, anon, authenticated; / grant execute on function public.refresh_work_stats(int) to service_role;
63. `work_progress_all()` → `setof public.work_stats`  
   - 언어: plpgsql; SECURITY DEFINER: 예; search_path: `''`  
   - 실행 권한: revoke execute on function public.work_progress_all() from public, anon; / grant execute on function public.work_progress_all() to authenticated, service_role;

## API 이전 시 분류 규칙

1. **공개 읽기**: 기존 공개 SELECT와 동등한 필드·숨김 필터만 노출한다.
2. **로그인 사용자**: 세션에서 얻은 사용자 ID만 사용하고 요청 본문의 author/user ID는 신뢰하지 않는다.
3. **기여자(editor)**: 번역 저장은 append-only revision으로 기록하고 parent/current revision 충돌을 트랜잭션으로 검사한다.
4. **검토자(reviewer)**: 검토 완료·표기집·번역안 채택 권한을 개별 endpoint에서 확인한다.
5. **관리자**: 계정·권한·차단·숨김·신고 처리·작품 메타데이터 작업은 서버에서 관리자 권한을 재확인한다.
6. **내부 작업**: 통계 트리거, 배치 refresh, 백업 복구 함수는 공개 HTTP endpoint로 만들지 않는다.

## 반드시 별도 검증할 위험 영역

- `save_translation`: 동시 편집, parent revision, 현재 revision 갱신의 원자성
- `split_line` / `merge_line`: passage 식별자·순서·retired/moved 상태와 댓글·신고·북마크·목차 관계
- `hide_revision` / `restore_history` / `link_restored`: 숨김 원문 보호 및 복구 이력
- `set_role` / `set_admin` / `set_blocked` / `set_permission`: 권한 상승 방지 및 감사 기록
- `delete_account`: 계정 삭제와 익명화된 번역 이력 보존
- `work_progress_all` 및 통계 트리거: 공개 읽기와 내부 재계산 권한 분리

## 다음 구현 게이트

이 문서만으로 SQL migration이나 API endpoint를 자동 생성하지 않는다. 다음 단계에서는 함수별 실제 본문과 호출부를 대조해 입력 검증, 권한 조건, 트랜잭션 경계, 부작용을 명세한 뒤 로컬 PostgreSQL 테스트를 추가한다.
