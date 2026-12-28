# GitHub PR 자동화 안내

## 자동 PR 생성

`feat/*`, `fix/*`, `refactor/*`, `docs/*`, `test/*` 브랜치에 커밋을 푸시하면 `.github/workflows/auto-pr.yml`이 같은 브랜치의 Draft PR을 생성합니다. 이미 열린 PR이 있으면 중복 생성하지 않습니다. PR은 항상 `main`을 대상으로 합니다. 자동 PR 생성 뒤에는 GitHub 토큰으로 인해 생략될 수 있는 기본 PR 이벤트를 보완하기 위해 CI와 리뷰를 `workflow_dispatch`로 별도 실행합니다.

## 자동 리뷰

`.github/workflows/automated-review.yml`은 PR이 열리거나 새 커밋이 올라올 때 실행됩니다.

- 정적 점검은 API 키 없이 실행되며 인증·데이터·배포 관련 파일 변경, 위험한 코드 패턴, 테스트 변경 여부를 요약합니다.
- AI 리뷰를 사용하려면 저장소의 **Settings → Secrets and variables → Actions → New repository secret**에서 `OPENAI_API_KEY`를 등록해야 합니다.
- 선택적으로 Actions Variables에 `OPENAI_REVIEW_MODEL`을 지정할 수 있습니다. 기본 모델은 `gpt-6.3-astra`입니다.
- AI 검토에는 PR diff가 OpenAI API로 전송됩니다. 일반적인 비밀키 패턴은 가리고, `.env`, 인증정보 파일과 개인키 파일은 제외합니다. 그럼에도 민감한 내용을 PR에 올리지 않는 것이 우선입니다.
- AI 리뷰는 PR에 COMMENT 리뷰로 게시되며 승인(Approve)이 아닙니다. API 키가 없으면 정적 점검만 수행합니다.
- 포크에서 온 PR은 GitHub의 토큰·시크릿 제한 때문에 AI 검토나 리뷰 댓글이 제한될 수 있습니다.

## 의존성 업데이트

Dependabot이 매주 월요일 웹 의존성(npm), 파이프라인 의존성(pip), GitHub Actions 버전을 점검하고 PR을 생성합니다.

## main 브랜치 보호(저장소 관리자 설정 필요)

현재 연결된 GitHub 작업 권한은 파일·브랜치·PR 작성은 지원하지만 저장소 브랜치 보호 규칙을 변경하는 관리 API는 제공하지 않습니다. 다음 설정은 저장소 소유자가 GitHub 웹 화면에서 적용해야 합니다.

1. **Settings → Rules → Rulesets → New branch ruleset**을 엽니다.
2. 대상 브랜치 패턴에 `main`을 지정하고 규칙을 활성화합니다.
3. **Require a pull request before merging**을 켭니다.
4. 다른 유지보수자가 리뷰할 수 있는 경우 승인 1건을 요구하고, 오래된 승인 무효화 및 대화 해결을 켭니다.
5. **Require status checks to pass**에서 실제 PR 체크 목록에 표시되는 `test`, `lexicon`, `build`, `Review PR changes`를 선택합니다. 체크 이름은 첫 자동화 실행 후 GitHub UI에 표시되는 이름을 기준으로 선택하세요.
6. 직접 푸시와 force-push를 막습니다.

저장소에 리뷰어가 한 명뿐이라면 승인 1건을 강제하기 전에 다른 유지보수자를 추가해야 합니다. 작성자는 자신의 PR을 승인할 수 없으므로, 그 전에 규칙을 강제하면 병합이 막힐 수 있습니다.

## 병합 원칙

자동 리뷰와 CI는 검토를 돕는 장치입니다. 자동화는 PR을 승인하거나 병합하지 않으며, 최종 병합은 사람이 수행합니다.
