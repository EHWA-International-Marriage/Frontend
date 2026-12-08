# 이화국제결혼 홈페이지

다문화가정이 운영하는 국제결혼 정보회사 이화국제결혼의 홈페이지입니다. 내용은 기존 홈페이지(goodwed.kr)를 바탕으로 했습니다.

- 화면과 스타일은 `index.html`, 하위 페이지 내용은 `pages.js`에 있습니다.
- 페이지마다 실제 주소가 있습니다. 예: `/cost-uz/`, `/documents/`, `/notice/`
- `scripts/build.mjs`가 페이지별 HTML(내용이 미리 채워진 상태), `sitemap.xml`, `robots.txt`를 `dist/`에 만듭니다. Netlify는 배포할 때 이 빌드를 실행합니다.
- 로그인, 회원가입, 상담 신청은 `app.js`가 백엔드 API(Backend 저장소)를 호출해 처리합니다.
- 알림방, 결혼스토리, 성혼커플은 빌드할 때 백엔드에서 글을 받아 글마다 페이지를 만듭니다. 커뮤니티 게시판은 `community.js`가 화면에서 불러옵니다.
- 로컬에서 보기: `node scripts/build.mjs && python3 -m http.server 3000 -d dist` 실행 후 http://localhost:3000 (Node 18 이상). 회원 기능까지 보려면 백엔드를 8080 포트로 켜 둡니다.

## 작업 방법

`main`은 실제 사이트입니다. 브랜치를 만들어 작업하고 PR로 `develop`에 합친 뒤, 배포할 때 `main`으로 보냅니다. 자세한 규칙은 [CONTRIBUTING.md](CONTRIBUTING.md)에 있습니다.

## Netlify 배포

`netlify.toml`에 설정이 들어 있습니다. Netlify가 `node scripts/build.mjs`로 `dist/`를 만들어 배포합니다.
환경변수 `API_URL`(백엔드 주소)이 없으면 빌드가 실패합니다. 사이트와 백엔드가 같은 도메인 아래에 있지 않으면 `API_PROXY=true`도 넣습니다. 그러면 Netlify가 `/api/*` 요청을 백엔드로 전달해 로그인이 유지됩니다(백엔드에는 `COOKIE_PATH_PREFIX=/api`). 자동 입력 방지를 쓰려면 `TURNSTILE_SITE_KEY`도 넣습니다.
Netlify에서 이 GitHub 저장소를 연결하면 `main`에 push할 때마다 자동으로 다시 배포됩니다.
