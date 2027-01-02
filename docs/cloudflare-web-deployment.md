# Cloudflare Workers 웹 배포 준비 (Supabase 유지)

이 절차는 GitHub Pages를 종료하거나 새 사이트를 배포하지 않는다. 별도 PostgreSQL, 데이터 이전, 인증 변경도 하지 않는다.

## 후보 구성과 사전 점검

- `web/wrangler.site.toml`: Vite의 `web/dist`를 정적 자산으로 사용하는 별도 Workers 후보. 기존 `api/wrangler.toml` 및 GitHub Pages 워크플로와 무관하다.
- Vite의 상대 자산 경로와 해시 라우팅(`#/w/...`)을 그대로 사용한다. 루트의 HTML이 브라우저에서 해시 경로를 해석하므로 없는 JSON/GZIP 경로를 HTML로 돌려주는 fallback은 사용하지 않는다.
- Workers Free의 정적 파일 제한(20,000개, 개별 파일 25 MiB)을 검사한다. 실제 배포 제한은 가입 또는 배포 직전에 [Cloudflare 공식 제한 문서](https://developers.cloudflare.com/workers/platform/limits/#static-assets)로 다시 확인한다.
- 검사 도구는 업로드하지 않고 명령 실행 시점의 파일 수·용량·큰 파일·필수 파일만 확인한다. 환경 변수 파일이나 심볼릭 링크가 산출물에 포함되면 실패한다. 모든 제한과 비밀값 노출을 발견하는 보안 감사 도구는 아니다.

## 로컬 단계

Node.js 22 이상, 기존 웹 빌드가 필요하다. 먼저 비밀값 없이 확인한다.

```bash
cd web
npm ci
npm run build
node --test tests/cloudflare-assets.test.mjs
node scripts/check-static-assets.mjs
```

배포에는 **사전·형태 분석 자료도 필요**하다. 현행 `.github/workflows/pages.yml`과 동일하게 저장소 루트에서 전체 분석 자료를 생성하고 다시 빌드한 뒤 다음 검사로 누락을 확인한다.

```bash
# 저장소 루트. 기존 파이프라인의 시스템 의존성 설치가 먼저 필요하다.
pipeline/setup_lexicon.sh
python pipeline/lexicon.py
cd web
npm run build
node scripts/check-static-assets.mjs --require-lexicon
manifest_dir="$(mktemp -d)"
node scripts/r2-manifest.mjs write public/data "$manifest_dir/data-manifest.json"
node scripts/r2-manifest.mjs verify dist/data "$manifest_dir/data-manifest.json"
```

이 검사가 실패하면 파일을 누락시켜 맞추거나 유료 서비스에 가입하지 않는다. 큰 파일·많은 shard를 확인하여 기존 기능을 보존하는 자산 구조를 검토하고 사용자에게 선택지를 보고한다.

후보 CI(`Web hosting preflight`)는 Pages와 동일한 전체 사전 생성 절차를 사용한다. `EXARCHIVO_LEX_SLUGS`를 비워 표본 한 작품만 생성하는 일반 CI와 구분한다. 전체 Vite 빌드에서 `--require-lexicon` 검사는 작품 목록의 각 원문, 형태 분석, 문맥 분석 경로와 언어별 용례·사전 shard의 존재 및 비어 있지 않은 파일을 확인한다. 추가로 원본 `public/data`와 `dist/data`의 모든 상대 경로·크기·SHA-256을 비교하므로 원문 및 일부 shard 누락/변경도 실패한다.

전체 생성/빌드 결과의 CI 성공을 확인하기 전에는 한도 충족을 확정하지 않는다. 이 검사는 운영 비밀값 없이 기본 빌드로 실행하며 실제 Wrangler 라우팅, 로그인, Cloudflare 배포까지 보장하지 않는다.

## Supabase 설정

기존 사이트와 동일한 `VITE_SUPABASE_URL` 및 브라우저 공개용 `VITE_SUPABASE_ANON_KEY`를 미래의 빌드 환경에 설정한다. `KOPUB_WEBFONT` 설정도 현행과 동일하게 유지한다. URL과 공개 키가 없는 빌드는 기존과 동일한 읽기 전용 모드다. **DB 연결 문자열, service role key, OAuth secret을 Vite 빌드 환경에 넣지 않는다.**

로그인 코드는 현재 `location.origin + location.pathname`으로 리다이렉트 주소를 구성한다. 추후 별도 승인으로 Workers 미리보기 주소가 생기면 해당 정확한 주소를 Supabase Auth redirect URL 허용 목록에 추가할 필요가 있다. 기존 GitHub Pages 주소, 기존 Supabase 프로젝트와 Google OAuth의 Supabase 콜백은 유지한다. 이 문서와 초기 설정은 허용 목록을 직접 수정하지 않는다.

## 배포 전 검증 체크리스트

- [ ] 전체 사전 포함 산출물의 한도 검사.
- [ ] Wrangler 로컬 미리보기에서 루트, 해시 주소, JS/CSS/글꼴·JSON 및 GZIP 데이터가 정상 동작하는지 확인.
- [ ] 존재하지 않는 파일이 404를 반환하는지 확인.
- [ ] Vite CSP의 Supabase origin, 외부 링크, 프레임 보호, 리퍼러 정책을 확인하고 헤더 설정을 별도로 검토.
- [ ] 기존 사이트와 읽기, 검색, 사전, 참고문헌, 로그인, 검토·편집 등 기능 동등성 확인. 운영 데이터에 대한 시험 쓰기는 금지.
- [ ] 사용자 승인 후에만 Cloudflare 계정/미리보기 배포 및 Supabase 리다이렉트 허용 설정.
- [ ] 별도 승인 후에만 기존 서비스 트래픽/DNS 전환. 초기에는 GitHub Pages를 유지하고 원래 호스팅으로 롤백할 수 있도록 준비.

참고: [Workers 정적 자산](https://developers.cloudflare.com/workers/static-assets/), [GitHub Pages에서 Workers로 이전](https://developers.cloudflare.com/workers/static-assets/migration-guides/github-pages-to-workers/), [Wrangler 설정](https://developers.cloudflare.com/workers/wrangler/configuration/).

## R2 공개 파일 저장소 준비

R2는 Supabase DB를 대신하지 않는다. 후보 이전 대상은 저장소의 공개 정적 파일과 배포 시 생성하는 압축 사전/형태 분석 shard뿐이다. DB 행, 번역 revision, 계정·권한·댓글, Supabase Auth/Storage의 비공개 객체는 이 절차에서 복사하지 않는다.

현재 브라우저는 작품 JSON, 미터 데이터, 읽을거리 JSON과 사전 shard를 상대 경로 `data/...`에서 요청한다. R2에 객체를 업로드해도 앱이 자동으로 그 파일을 읽지는 않는다. 별도 승인 후 공개 HTTPS origin을 정하고 CORS/CSP, 캐시, Content-Type 및 gzip 응답을 설정하고, 브라우저 URL 구성과 fallback을 추가해 검증해야 한다. 특히 JSON 원본과 `.json.gz` 객체는 기존 압축 해제 코드와 호환되는지 확인한다.

제안된 복사 절차는 로컬/CI에서 파일 목록, byte 크기와 SHA-256 manifest를 만들고, R2 업로드 결과를 다시 읽어 해시를 비교하는 방식이다. 키는 저장소의 상대 경로를 보존한다. 실행은 dry-run이 기본이며, 명시적 대상 bucket과 별도 R2 자격 증명이 주어지기 전에는 업로드하지 않는다. 대상이 비어 있지 않거나 경로가 중복될 경우 중단한다. 검증이 끝나도 기존 원본을 삭제하지 않는다.

R2 public access는 기본 비활성이다. 운영 공개와 custom domain 설정은 별도 승인 뒤에만 진행한다. R2의 인터넷 egress는 무료로 안내되지만 저장량과 Class A/B 요청에는 비용과 무료 사용량 한도가 있으므로 실제 월 비용은 사용량에 따라 산정한다. 참고: [공개 버킷](https://developers.cloudflare.com/r2/buckets/public-buckets/), [요금](https://developers.cloudflare.com/r2/pricing/).

### 적용 순서

1. 공개 데이터 디렉터리와 생성 산출물을 manifest로 측정한다.
2. local R2 simulator 또는 CI fixture로 dry-run과 업로드/다운로드 해시 검증을 시험한다.
3. 별도 승인 뒤 비운 preview bucket에 복사하고 파일을 공개하지 않은 상태에서 검증한다.
4. 공개 URL/CORS/캐시를 승인 후 시험하고 브라우저 동작을 확인한다.
5. 앱 전환 후에도 기존 정적 호스팅을 유지한다. 충분한 관찰 기간과 명시적 승인 없이 원본이나 GitHub Pages 자료를 삭제하지 않는다.


## SHA-256 manifest 도구 (로컬 검증만)

`web/scripts/r2-manifest.mjs`는 공개 파일 디렉터리의 경로·크기·SHA-256 목록을 deterministic JSON으로 작성하거나 현재 파일과 비교한다. R2 API/계정에 연결하지 않고 업로드·삭제도 하지 않는다. manifest는 대상 공개 디렉터리 바깥 경로에 저장해야 하며, 기존 파일을 덮어쓰지 않는다. 환경 변수 파일과 심볼릭 링크가 발견되면 중단한다.

```bash
cd web
node --test tests/r2-manifest.test.mjs
node scripts/r2-manifest.mjs write public/data /tmp/exarchivo-public-data-manifest.json
node scripts/r2-manifest.mjs verify public/data /tmp/exarchivo-public-data-manifest.json
```

압축 사전은 배포 때 생성되므로 실제 전체 후보를 측정하려면 `web/dist/data`에 포함한 빌드 산출물로 실행한다. 테스트는 fixture 파일만 사용한다. 해시 일치는 업로드 대상의 내용 동일성을 검증할 때 사용할 수 있지만 공개 접근 제어, MIME/CORS, 캐시 또는 서비스 동작을 보장하지 않는다.

### R2 저장소 어댑터 및 로컬 fixture 검증

서버 측 준비 모듈 `api/src/r2-preview-storage.js`를 추가했다. 기존 Worker 진입점과 웹 앱에서는 호출하지 않으며, 실제 Wrangler 구성에 바인딩을 추가하지 않았다. 기존 Supabase Storage의 객체나 권한은 변경하지 않는다.

`cd api && npm test`로 manifest 기반 JSON/GZIP fixture의 쓰기·읽기, SHA-256 비교, 조건부 덮어쓰기 방지, 잘못된 키·크기·메타데이터 거부 및 기본 비활성 상태를 검사한다. 가짜 R2 바인딩만 사용하므로 실제 파일 복사, Cloudflare 계정, 운영 비밀값은 필요하지 않다.

이 단계는 25 MiB 이하의 공개 JSON/GZIP 객체에 한정된 내부 어댑터 검증이다. 향후 PDF/XML/이미지 및 큰 로우데이터의 스트리밍·multipart 처리, 서버 측 권한 확인, 메타데이터/기존 Storage 호환 검증, Wrangler 로컬 런타임 검증은 별도 단계로 남겨 둔다. 실제 버킷 연결과 데이터 이전은 별도 승인 없이는 진행하지 않는다. 비활성 바인딩 예시와 공식 문서는 [API README](../api/README.md#r2-public-data-preview-storage-disconnected-foundation)를 참고한다.

## 운영 원전 데이터 갱신 (새 작품을 exarchivo.com에 올리기)

작품 목록·원문·사전은 운영 Worker가 가리키는 R2 release(`PUBLIC_DATA_PREFIX`)에서 읽는다. 원문을 추가했으면 DB 적재(Load texts)만으로는 사이트에 보이지 않는다.

1. main에 병합한 뒤 "Load texts"를 실행한다.
2. "Deploy Cloudflare web"을 `production=true`, `web_only=false`로 실행한다. 전체 사전을 생성해 운영 버킷의 새 폴더 `releases/<run id>-<attempt>`에 올리고, 다시 내려받아 해시를 비교한 뒤 Worker가 그 폴더를 읽게 한다.

이전 release는 지우지 않는다. 되돌리려면 실행 로그의 "Previous release" 값을 `PUBLIC_DATA_PREFIX`로 다시 배포한다. R2 자격 증명(`R2_ACCESS_KEY_ID`)에 운영 버킷 쓰기 권한이 없으면 업로드 전 확인에서 멈추며 운영 사이트는 바뀌지 않는다.
