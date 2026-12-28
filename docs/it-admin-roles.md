# 운영 역할 및 최초 수퍼어드민 지정

수퍼어드민은 일반 관리자 기능과 IT 운영 조회 권한을 갖고 다른 계정의 관리자, IT 관리자, 수퍼어드민 권한을 지정한다. 관리자는 콘텐츠와 회원 관리, IT 관리자는 운영 조회, 검토자는 검토 및 기여, 기여자는 번역 기여를 담당한다. 승인 대기는 별도 계정 상태이며 권한이 없다. 기존 기여/검토 권한은 별도로 승인된 경우 유지된다.

최초 수퍼어드민은 운영 DB의 SQL Editor에서 **확인한 계정 UUID**로 지정한다. ExArchivo는 표시 이름일 수 있어 이름만으로 권한을 부여하지 않는다. Authentication > Users에서 본인 계정의 UUID와 이메일을 확인한 다음, 스키마 반영 후 아래 SQL의 UUID 자리표시자를 실제 값으로 교체하여 실행한다.

```sql
update public.profiles
set is_admin = true, is_superadmin = true
where id = '<VERIFIED_AUTH_USER_UUID>'::uuid
  and not is_blocked
returning id, display_name, is_admin, is_superadmin;
```

반환 행이 정확히 하나인지 확인한다. 기존 관리자는 콘텐츠 권한을 유지하지만 운영 권한 지정은 수퍼어드민에게 제한된다. 최초 수퍼어드민을 지정하기 전에는 관리자 승격을 할 수 없으므로 스키마 적용과 계정 지정을 함께 진행한다. 운영 DB 정보는 저장소나 브라우저에 비밀키로 저장하지 않는다.

IT 운영 대시보드에서 PostgreSQL 실제 크기와 지정 테이블의 데이터·인덱스 총 크기를 조회한다. 이는 Supabase 청구 용량이나 Storage/R2 사용량과 동일한 지표가 아니다. 시계열 지표, GitHub 실시간 CI 및 R2 통합, 코드 변경/PR 생성 연동은 후속 작업이며 기존 GitHub 링크로 접근한다.
