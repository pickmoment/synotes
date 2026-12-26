# Synotes 수동 클라우드 백업

백업과 복원을 누를 때만 선택한 서비스에 연결합니다. 작업할 때마다 계정 인증을 요청하며 Synotes는 액세스 토큰을 디스크에 저장하지 않습니다. 브라우저가 서비스의 로그인 세션을 유지할 수 있습니다.

서비스별로 `synotes-backup.json` 한 파일을 사용합니다. 백업하면 같은 계정의 이전 파일을 덮어씁니다. 여러 기기에서 동시에 백업하면 마지막으로 저장한 내용만 남을 수 있습니다. 업로드하는 JSON에는 메모 내용이 들어가며 앱에서 별도로 암호화하지 않습니다.

## 앱에서 연결하기

**백업 및 복원 → 클라우드 연결 설정**에서 사용할 서비스의 콘솔을 엽니다. 아래 등록 절차를 마친 뒤 공개 클라이언트 ID 또는 앱 키를 입력하고 **설정 저장**을 누르세요. 화면에 현재 사이트에 맞는 등록 주소가 표시됩니다.

설정은 해당 브라우저와 사이트의 로컬 저장소에 보관하며 노트 백업에서 제외합니다. 저장 시에는 형식만 확인합니다. 실제 로그인은 서비스의 **백업** 또는 **복원**을 누를 때 진행됩니다. 값을 지우고 저장하면 해당 서비스 사용이 해제됩니다. **기본값 복원** 후 **설정 저장**을 누르면 빌드 시 지정한 값으로 돌아갑니다. `local-only` 빌드에서는 클라우드 설정과 서비스가 표시되지 않습니다.

## 배포 기본값 설정 (선택)

1. 저장소의 `app/`에 `.env.local`을 만듭니다. `.env.example`의 두 변수를 복사하고 사용할 서비스의 값만 입력합니다. 브라우저가 읽는 공개 식별자이므로 클라이언트 보안 비밀, 앱 시크릿, 토큰을 넣지 마세요.
2. 개발 중에는 `npm run dev`를 실행합니다. 값을 바꿨다면 서버를 다시 시작합니다. 아래 예시는 `http://localhost:5173/`을 사용합니다. 실제 주소의 호스트와 포트가 다르면 각 서비스에도 실제 주소를 등록하세요.
3. 배포할 때는 빌드 전에 환경 변수를 지정합니다. `npm run build`는 두 서비스를 모두 포함합니다. `npm run build:drive`, `npm run build:dropbox`는 서비스 하나만 포함하며 `npm run build:local`은 두 서비스를 모두 제외합니다. 키가 비어 있는 서비스는 연결할 수 없습니다.
4. `app/dist` 폴더를 HTTPS에서 제공하고 앱 경로 끝에 `/`를 붙입니다. 아래 배포 예시는 `https://notes.example.com/synotes/`입니다. 브라우저에서 앱의 로그인 팝업을 허용하세요.

## Google Drive

1. [Google Cloud 콘솔](https://console.cloud.google.com/)에서 프로젝트를 선택하거나 만들고 **API 및 서비스 → 라이브러리**에서 **Google Drive API**를 사용 설정합니다.
2. **Google Auth Platform**에서 브랜드와 대상 사용자를 설정합니다. 테스트 모드인 경우 사용할 Google 계정을 테스트 사용자로 등록합니다. 데이터 액세스에 `https://www.googleapis.com/auth/drive.appdata` 범위를 추가합니다.
3. **클라이언트**에서 OAuth 클라이언트 ID를 만들고 유형으로 **웹 애플리케이션**을 선택합니다. 승인된 JavaScript 원본에 `http://localhost:5173`, `https://notes.example.com`처럼 경로를 뺀 주소를 각각 등록합니다. Google Identity Services 토큰 팝업 방식에는 별도 리디렉션 URI가 필요하지 않습니다.
4. 앱의 **Google OAuth 클라이언트 ID** 또는 배포 환경의 `VITE_GOOGLE_CLIENT_ID`에 `.apps.googleusercontent.com`으로 끝나는 클라이언트 ID를 입력합니다. 백업은 일반 Drive 파일 목록에 표시되지 않는 앱 전용 `appDataFolder`에 저장됩니다. 처음 로그인할 때 팝업이 차단되면 팝업을 허용한 뒤 버튼을 다시 누르세요.

## Dropbox

1. [Dropbox App Console](https://www.dropbox.com/developers/apps)에서 **Create app → Scoped access → App folder**를 선택하고 앱 이름을 지정합니다. 앱 폴더가 접근 범위를 제한하므로 이 설정이 중요합니다.
2. **Permissions**에서 `files.content.read`, `files.content.write`를 선택하고 **Submit**으로 저장합니다.
3. **Settings → OAuth 2 → Redirect URIs**에 앱 경로 아래의 `oauth.html` 전체 URL을 등록합니다. 위 예시에서는 `http://localhost:5173/oauth.html`과 `https://notes.example.com/synotes/oauth.html`을 각각 추가합니다. 대소문자, 포트, 경로가 일치해야 합니다.
4. **Settings**의 **App key**를 앱의 **Dropbox 앱 키** 또는 배포 환경의 `VITE_DROPBOX_APP_KEY`에 입력합니다. 앱은 PKCE와 단기 액세스 토큰을 사용합니다. 백업은 Dropbox의 앱 전용 폴더에 저장됩니다.
5. 호스팅 서버는 `oauth.html`을 정적 파일 그대로 제공해야 합니다. 이 경로의 쿼리에는 일회용 인증 코드가 포함되므로 캐시와 요청 로그에서 제외하세요. 팝업 연결을 차단하는 `Cross-Origin-Opener-Policy: same-origin`을 사용한다면 앱에 `same-origin-allow-popups` 설정을 검토하세요.

다른 기기에서 복원할 때는 같은 클라우드 앱 설정과 같은 사용자 계정을 사용합니다. 운영 전에는 빈 테스트 계정에서 백업한 후 다른 브라우저 프로필에서 복원해 메모 내용을 확인하세요.
