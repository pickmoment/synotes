# Synotes 빌드

## GitHub Pages

[서비스 주소](https://pickmoment.github.io/synotes/)에서 앱을 열 수 있습니다. 공개 저장소의 [main 브랜치](https://github.com/pickmoment/synotes/tree/main)에 앱, 확장 프로그램, 공통 모듈의 소스와 작업 이력을 보관합니다. GitHub Pages의 **Settings → Pages → Source**는 **Deploy from a branch**이며 `gh-pages` 브랜치의 루트(`/`)에 웹 앱의 운영 빌드만 게시합니다.

다시 배포할 때는 다음 순서로 진행합니다.

1. 소스 디렉터리에서 `npm run build:app`로 검사와 운영 빌드를 완료합니다.
2. 별도 디렉터리에 원격 `gh-pages`만 체크아웃합니다. 이전 배포의 정적 파일을 최신 `app/dist/`의 **내용물**로 교체하고 빈 `.nojekyll` 파일은 유지합니다. 저장소 루트에 `index.html`이 있어야 합니다.
3. 배포 파일만 변경되었는지 검토하고 해당 브랜치에 커밋 후 push합니다. GitHub Pages가 변경된 사이트를 게시합니다.

클라우드 사용 시 Google의 승인된 JavaScript 원본으로 `https://pickmoment.github.io`, Dropbox의 Redirect URI로 `https://pickmoment.github.io/synotes/oauth.html`을 등록합니다. 해당 앱 ID는 브라우저의 **백업 및 복원 → 클라우드 연결 설정**에서 입력합니다. 로컬 미리보기에서 사용하던 노트는 파일로 백업한 뒤 서비스 주소에서 복원하세요.

## 로컬 빌드

프로젝트 루트에서 Node.js 22.18 이상으로 실행합니다.

| 명령                    | 포함하는 클라우드 제공자 |
| ----------------------- | ------------------------ |
| `npm run build:app`         | Google Drive, Dropbox    |
| `npm run build:local`   | 없음                     |
| `npm run build:drive`   | Google Drive             |
| `npm run build:dropbox` | Dropbox                  |

빌드를 실행하면 타입 검사, Node 테스트, 프로덕션 번들 생성, Playwright 테스트가 차례로 실행됩니다. 빌드 결과는 `app/dist/`에 있습니다. Playwright는 Windows에서 Microsoft Edge를 사용합니다. 다른 운영체제에서는 먼저 `npx playwright install chromium`으로 Chromium을 설치합니다.

- `npm ci`로 패키지를 설치합니다.
- `npm run dev`로 개발 서버를 엽니다.
- `npm run preview`로 빌드 결과를 미리 봅니다.
- `app/.env.example`을 참고해 사용하는 제공자의 환경 변수를 `app/.env.local`에 설정합니다.

`app/dist/`는 HTTPS 정적 서버나 localhost에서 제공합니다. 브라우저가 서비스 워커 설치를 마치면 앱 화면, 아이콘, 필요할 때 로드하는 코드가 오프라인에서 열립니다. OAuth 콜백과 API 요청은 서비스 워커 캐시를 사용하지 않습니다.
