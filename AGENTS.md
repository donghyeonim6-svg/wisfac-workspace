# WISFAC 개발 지침

소스코드 수정 부분에 한글로 `//LIM_년월일 : 수정내용`을 기재합니다. 주석 문법은 각 언어에 맞게 적용합니다. JSON에는 주석을 넣지 않습니다.

- 이 저장소는 기존 Sites 서비스와 분리된 무료 시험 서버용입니다.
- 개발은 별도 브랜치에서 진행하고 변경분을 확인합니다. main에 반영하면 연결된 Render 서비스가 자동으로 배포합니다.
- 운영 키, 실제 직원 정보, 메일 원문, 거래 파일과 로컬 DB는 커밋하지 않습니다.
- DB를 변경할 때는 기존 drizzle SQL을 그대로 두고 다음 번호의 SQL 파일을 추가합니다. 문장 사이에는 `--> statement-breakpoint`를 넣습니다.
- 검증 순서는 npm run check, npm test, npm run build, npm run test:api 입니다.
