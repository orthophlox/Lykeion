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
```

이 검사가 실패하면 파일을 누락시켜 맞추거나 유료 서비스에 가입하지 않는다. 큰 파일·많은 shard를 확인하여 기존 기능을 보존하는 자산 구조를 검토하고 사용자에게 선택지를 보고한다.

현재 추가된 CI는 Node 단위 테스트와 **사전 생성 전** Vite 빌드 한도 검사를 한다. 전체 사전 포함 실배포 가능성, Wrangler 실행 동등성 및 Cloudflare 실제 배포는 아직 확인하지 않았다.

## Supabase 설정

기존 사이트와 동일한 `VITE_SUPABASE_URL` 및 브라우저 공개용 `VITE_SUPABASE_ANON_KEY`를 미래의 빌드 환경에 설정한다. `KOPUB_WEBFONT` 설정도 현행과 동일하게 유지한다. URL과 공개 키가 없는 빌드는 기존과 동일한 읽기 전용 모드다. **DB 연결 문자열, service role key, OAuth secret을 Vite 빌드 환경에 넣지 않는다.**

로그인 코드는 현재 `location.origin + location.pathname`으로 리다이렉트 주소를 구성한다. 추후 별도 승인으로 Workers 미리보기 주소가 생기면 해당 정확한 주소를 Supabase Auth redirect URL 허용 목록에 추가할 필요가 있다. 기존 GitHub Pages 주소, 기존 Supabase 프로젝트와 Google OAuth의 Supabase 콜백은 유지한다. 이 문서와 초기 설정은 허용 목록을 직접 수정하지 않는다.

## 확정 도메인: exarchivo.com

사용자는 기존 블로그를 Lykeion으로 교체하여 루트 도메인 `https://exarchivo.com`을 최종 주소로 사용하기로 결정했다. 초기 후보 구성에는 실제 custom domain route를 등록하지 않는다. `www.exarchivo.com` 및 다른 서브도메인은 변경 대상으로 확정되지 않았다.

전환은 아래 순서와 별도 명시적 승인으로만 진행한다.

1. 현재 블로그의 콘텐츠·첨부파일 및 설정을 사용자가 승인한 방식으로 백업하고 복구 절차를 확인한다.
2. 현재 도메인 등록기관, DNS 호스트·Cloudflare zone 여부와 필요한 DNS 레코드(웹, 메일 MX/TXT 및 기타 서브도메인)를 확인해 전환 전 기록한다. 도메인 전체 네임서버나 메일 레코드를 무조건 변경하지 않는다.
3. 별도 Workers 미리보기 주소에서 전체 사전 포함 빌드, 로그인, 공개/관리자 기능과 기존 GitHub Pages의 보존을 검증한다.
4. 실제 연결 전 Supabase Auth에 정확한 `https://exarchivo.com/` 리다이렉트 URL을 추가할 계획을 확인한다. 기존 허용 URL과 OAuth 콜백은 유지한다.
5. 별도 사용자 승인 후 Cloudflare의 Custom Domain 연결 절차를 이용해 루트 주소만 전환한다. 도메인/인증서를 확인하고 기존 블로그 접속 변경 및 이전 URL 보존 정책을 적용한다. 참고: [Workers Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).
6. HTTPS와 인증/권한, 작품 본문·사전·검색, 관련 파일 경로와 메일 서비스 영향을 확인한다. 문제가 생기면 기존 웹 DNS 기록 및 기존 호스팅 연결을 복구하고 Supabase 데이터에는 변경을 가하지 않는다.

현재 도메인 DNS, 블로그, Cloudflare 계정, 기존 Supabase는 조회하거나 수정하지 않았다. 주소 확정은 즉시 전환에 대한 승인이 아니다.

## 배포 전 검증 체크리스트

- [ ] 전체 사전 포함 산출물의 한도 검사.
- [ ] Wrangler 로컬 미리보기에서 루트, 해시 주소, JS/CSS/글꼴·JSON 및 GZIP 데이터가 정상 동작하는지 확인.
- [ ] 존재하지 않는 파일이 404를 반환하는지 확인.
- [ ] Vite CSP의 Supabase origin, 외부 링크, 프레임 보호, 리퍼러 정책을 확인하고 헤더 설정을 별도로 검토.
- [ ] 기존 사이트와 읽기, 검색, 사전, 참고문헌, 로그인, 검토·편집 등 기능 동등성 확인. 운영 데이터에 대한 시험 쓰기는 금지.
- [ ] 사용자 승인 후에만 Cloudflare 계정/미리보기 배포 및 Supabase 리다이렉트 허용 설정.
- [ ] 별도 승인 후에만 기존 서비스 트래픽/DNS 전환. 초기에는 GitHub Pages를 유지하고 원래 호스팅으로 롤백할 수 있도록 준비.

참고: [Workers 정적 자산](https://developers.cloudflare.com/workers/static-assets/), [GitHub Pages에서 Workers로 이전](https://developers.cloudflare.com/workers/static-assets/migration-guides/github-pages-to-workers/), [Wrangler 설정](https://developers.cloudflare.com/workers/wrangler/configuration/).
