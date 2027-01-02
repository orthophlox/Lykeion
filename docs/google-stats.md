# Google 방문·검색 통계

1. Google Analytics 관리자에서 Ex ArchivO GA4 속성을 만들고 웹 데이터 스트림에 https://exarchivo.com 을 지정합니다. 향상된 측정(자동 페이지 조회·검색·양식 등)은 끄고 측정 ID G-…를 복사합니다. 광고용 기능과 Google 신호를 켜지 않습니다.
2. Search Console에서 URL 접두어 속성 https://exarchivo.com/ 을 추가합니다. HTML 태그 확인을 선택하고 google-site-verification의 content 값만 복사합니다. DNS 인증을 마친 도메인 속성은 이 태그가 필요 없습니다.
3. GitHub Settings → Secrets and variables → Actions → Variables에 공개 값 GA4_ID와 GOOGLE_SITE_VERIFICATION을 등록합니다. 비밀 키나 로그인 토큰을 넣지 않습니다. 두 설정은 독립적입니다. 변경 후 Deploy site를 다시 실행합니다. 다른 호스팅에서는 빌드 환경 변수 VITE_GA4_ID와 VITE_GOOGLE_SITE_VERIFICATION을 사용합니다.
4. 배포 후 Search Console에서 확인을 누르고 https://exarchivo.com/sitemap.xml 을 제출합니다. 인증 태그는 유지합니다. GA4의 실시간 보고서에서 동의한 브라우저로 방문을 확인합니다. GA4 관리자 → 제품 링크 → Search Console 링크에서 같은 웹 스트림과 확인한 속성을 연결할 수 있습니다.
5. 통계는 운영 도메인의 앱 화면에만 적용합니다. 연속된 동일 화면 유형은 한 번만 집계합니다. 검색어, 사용자 ID, 구절과 원본 URL은 이벤트에 넣지 않습니다. 상세 작품별 통계나 유입 경로 분석은 제공하지 않습니다. 정적 서지 페이지는 사이트맵에 포함되며 통계 태그를 실행하지 않습니다.

## 배포 전 검사

web 폴더에서 다음 명령을 실행합니다. 테스트는 Google 태그 요청을 가로채 실제 통계를 보내지 않습니다.

```sh
VITE_GA4_ID=G-AB12345678 VITE_GOOGLE_SITE_VERIFICATION=example_test_only_12345 npm run build
node tests/analytics.mjs
npm run build
```
