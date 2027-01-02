# exarchivo.com 배포

1. PR을 main에 병합한다. DB 구조 변경은 Apply DB schema가 적용한다.
2. 원문·번역 초벌·표기집·읽을거리를 DB에 반영할 때는 Load texts를 main에서 실행한다.
3. Deploy site를 main에서 실행한다. 웹이나 파이프라인 변경을 병합하면 자동 실행되므로 같은 커밋에서 이미 성공했다면 다시 실행할 필요가 없다. Load texts와 웹 배포는 독립적이다.

Deploy site는 exarchivo.com의 Cloudflare Worker를 갱신한다. 기존 GitHub Pages 사이트는 삭제하지 않으며 이 작업에서 갱신하지 않는다. 기존 작품 추가와 번역 자동화의 pages.yml 호출도 같은 절차를 사용한다.

- auto는 운영 R2 경로에 기록된 입력 해시를 web/public/data 및 사전 생성 코드의 Git 객체에서 산출한 해시와 비교한다. 첫 실행이나 해시 불일치 시 전체 배포한다.
- web은 기존 원전과 사전을 그대로 유지한다. 긴급 화면 패치 후에도 데이터 차이는 다음 auto에 남는다.
- full은 외부 사전 자료 갱신 등 Git 입력이 같아도 재생성이 필요할 때 쓴다.

새 R2 경로에는 빌드 목록에 있는 파일만 쓰고 각각 다시 읽어 검증한다. 이 단계에서 실패하면 기존 Worker와 원전 경로를 유지한다. 배포 후 검증 실패는 자동으로 되돌리지 않으므로 운영 상태와 이전 Worker 버전을 확인한다. main이 바뀌어 중단됐다면 최신 main에서 다시 실행한다.

기존 cloudflare-staging 환경의 CLOUDFLARE_API_TOKEN은 Worker 배포용이다. 전체 배포에는 운영 버킷에 대한 R2_ACCESS_KEY_ID와 R2_SECRET_ACCESS_KEY의 객체 쓰기·읽기 권한이 필요하다. 실패하면 작업 로그의 API 작업명과 키 적용 대상 버킷을 확인한다. 비밀값을 로그나 PR에 게시하지 않는다.
