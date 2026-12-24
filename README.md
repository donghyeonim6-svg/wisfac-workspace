# WISFAC 공동 개발 서버

웹과 API를 같은 Render Web Service에서 실행하는 독립 시험 버전입니다. GitHub 비공개 저장소의 main 브랜치에 새 커밋이 올라가면 Render가 빌드와 테스트를 실행하고 성공한 버전을 배포합니다. 기존 ChatGPT Sites의 계정, 데이터, 주소, 첨부는 자동 이전되지 않습니다. 이 저장소의 부서 명부에는 개발용 가명이 들어 있습니다.

<!-- //LIM_20261224 : 실제 시험 서버와 공동 개발자 초대 및 배포 확인 경로 추가 -->
## 연결된 WISFAC 시험 서버

- [로그인](https://wisfac-workspace.onrender.com/) · [직원 가입](https://wisfac-workspace.onrender.com/#join) · [첫 소유자 등록](https://wisfac-workspace.onrender.com/#setup)
- 첫 소유자는 [Render 환경 변수](https://dashboard.render.com/web/srv-dcmaldp42hec73dumlbg/env)에서 `WISFAC_SETUP_KEY` 행의 **Copy value**를 눌러 등록 화면의 초기화 키 칸에 붙여 넣습니다. 키를 다른 사람에게 보내거나 저장소에 올리지 마세요.
- 저장소 소유자가 [Collaborators](https://github.com/donghyeonim6-svg/wisfac-workspace/settings/access)에서 **Add people**로 개발자의 GitHub 사용자명을 초대합니다. 이 권한은 앱 직원 권한과 별개입니다.
- 변경 후 [Render 배포 이력](https://dashboard.render.com/web/srv-dcmaldp42hec73dumlbg)의 최신 **Live** 커밋이 GitHub main의 최신 커밋과 일치하는지 확인합니다. [상태 확인](https://wisfac-workspace.onrender.com/healthz) 응답만으로는 새 버전 적용 여부를 알 수 없습니다.
- 현재 무료 웹 서비스 1개를 사용합니다. `render.yaml` 변경도 자동 반영되므로 플랜, 추가 서비스, 디스크 항목을 검토한 뒤 병합하세요. 아래 2절은 다른 시험 환경을 새로 만들 때만 필요합니다.

## 1. 내 PC에서 실행

Node.js 24와 npm 환경에서 저장소 폴더를 열고 아래 명령을 차례로 실행합니다. Windows PowerShell에서 npm 실행이 제한되면 npm.cmd를 사용합니다.

~~~sh
npm ci
npm run build
npm run local
~~~

첫 실행은 터미널에 표시된 초기화 키를 복사해 http://127.0.0.1:8797/#setup 에서 첫 소유자를 만드세요. 아이디는 영문 또는 숫자로 시작하는 4~32자입니다. 첫 소유자의 비밀번호는 15자 이상으로 정합니다. 다시 로그인하면 관리자 메뉴를 사용할 수 있습니다. 로컬 DB는 .local/demo.db에 유지됩니다. 코드 변경 후에는 Ctrl+C로 종료하고 빌드와 실행을 반복하세요.

## 2. 무료 시험 서버 연결

1. GitHub Free의 본인 계정에 비공개 저장소 wisfac-workspace를 준비합니다. package.json, render.yaml 등이 저장소 첫 화면에서 보이도록 프로젝트 루트를 올립니다. ZIP 파일 자체를 올리지 마세요.
2. [Turso](https://app.turso.tech/)에서 Free 플랜으로 빈 **libSQL** 데이터베이스를 만듭니다. 가능하면 Singapore 가까운 위치를 사용하세요. 해당 DB의 libsql:// 주소와 읽기·쓰기 가능한 **데이터베이스 전용 토큰**을 준비합니다. 계정 관리용 토큰은 사용하지 마세요.
3. [Render](https://dashboard.render.com/)에서 GitHub를 연결할 때 WISFAC 저장소만 선택하세요. New에서 Blueprint를 선택하고 해당 저장소의 main 브랜치와 render.yaml을 연결합니다.
4. **Free 웹 서비스 1개**만 계획에 포함되었는지 확인하세요. 유료 DB, 디스크, 플랜, 유료 초과 사용, 카드 등록은 진행하지 마세요. 결제를 요구하면 중단합니다.
5. 설정 화면의 TURSO_DATABASE_URL에 DB 주소, TURSO_AUTH_TOKEN에 DB 전용 토큰을 입력하고 배포합니다. 채팅, 코드, 이슈, 커밋에 비밀 값을 넣지 마세요.
6. 서비스가 Live 상태가 되면 Render 환경 변수에서 자동 생성된 WISFAC_SETUP_KEY를 확인하고 새 HTTPS 주소 뒤에 /#setup 을 붙여 엽니다. 첫 소유자 등록 후 새 아이디로 로그인합니다. 이후에는 같은 키로 소유자를 더 만들 수 없습니다. 초기 등록을 마치면 키 노출을 피하고 비밀번호를 안전하게 보관하세요.
7. 일반 직원은 새 주소의 /#join 에서 가입합니다. 관리자 메뉴에서 신원을 확인하고 승인합니다. 직원용 비밀번호는 기존 앱과 같이 4자부터 허용하므로 시험용 계정에만 사용하고 충분히 긴 고유 비밀번호를 설정하세요.
8. 새 주소에서 테스트 자료를 업로드한 후 재배포하고 다시 내려받아 보존 여부를 확인하세요. 기존 직원 계정과 실제 업무 자료는 검증·백업 후 별도 이전이 필요합니다.

## 3. 개발자 초대와 배포

- GitHub 저장소 설정의 Collaborators에서 신뢰하는 개발자 계정만 초대합니다. 초대가 수락되면 상대방은 자기 GitHub 계정으로 저장소를 복제합니다. WISFAC 관리자 계정과 운영 키를 전달할 필요가 없습니다.
- 화면과 메뉴는 app/workspace.tsx, app/globals.css, 직원과 인계는 app/staff.tsx, app/ownership.tsx, 업무 기능은 app/api와 lib에서 수정합니다. DB와 파일 저장은 server/storage.ts, 외부 HTTP 요청 처리는 server/http.ts가 담당합니다.
- 별도 브랜치에서 테스트 후 main으로 합칩니다. main에 쓰기 권한이 있으면 서비스 코드를 바꾸고 저장 데이터에 접근할 수도 있으므로 신뢰하는 개발자만 초대하세요. 소유자 승인 절차는 자동으로 강제되지 않습니다.
- Render Events에서 배포 상태와 커밋을 확인합니다. DB 변경은 서버 시작 시 순서대로 적용합니다. 이전 버전으로 되돌려도 데이터는 자동 복구되지 않습니다. 새 마이그레이션은 검토 후 적용하세요.
- Windows, Android, iPhone 앱과 Outlook 도구는 기존 사이트 주소를 사용합니다. 새 주소에서 외부 검증이 끝나기 전에는 설치본을 교체하지 마세요. 새 서버에서 Outlook 연동을 쓰려면 연결 도구의 대상 주소와 수신 키를 모두 변경해야 합니다.

## 4. 무료 사용 시 확인사항

- [GitHub Free](https://docs.github.com/en/get-started/learning-about-github/githubs-plans)의 비공개 저장소를 사용합니다. 별도 GitHub Actions는 필요하지 않습니다.
- [Render Free](https://render.com/docs/free)는 시험용입니다. 15분간 요청이 없으면 서버가 대기 상태가 되며 다시 열 때 약 1분이 걸릴 수 있습니다. 월 750시간은 같은 워크스페이스의 무료 서비스가 공유하며 빌드 시간과 네트워크에도 한도가 있습니다. 한도 도달 시 다음 달까지 서비스나 새 배포가 멈출 수 있습니다.
- [Turso Free](https://turso.tech/pricing) 저장 공간은 계정 합계 5GB입니다. 첨부파일도 이 공간을 사용합니다. 파일당 최대 10MB입니다. 월간 읽기와 쓰기 한도도 확인하세요.
- 서버 로컬 디스크에 업무 DB나 업로드 파일을 저장하지 않습니다. 데이터베이스가 연결되지 않으면 서버가 배포 중 시작되지 않습니다.
- [Render Blueprint 안내](https://render.com/docs/infrastructure-as-code)와 [Turso 문서](https://docs.turso.tech/turso-cloud)를 참고하세요.

## 5. 배포 전 검증

~~~sh
npm run check
npm test
npm run build
npm run test:api
~~~

API 검증은 127.0.0.1:8796에서 독립된 메모리 DB를 사용합니다. 실제 메일 발송이나 운영 DB 변경은 수행하지 않습니다.
