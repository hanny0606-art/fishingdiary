# 피싱다이어리 웹 1차 출시

Expo + React Native Web 기반의 물때·해상날씨·출조 다이어리 서비스입니다.

## 로컬 실행

`.env.example`을 `.env`로 복사하고 실제 서버 API 키를 입력한 뒤 터미널 두 개를 사용합니다.

```bash
npm run dev:api
npm run web
```

- 웹 화면: `http://localhost:8081`
- 로컬 API 게이트웨이: `http://localhost:8788`
- LAN에서는 두 포트가 모두 접근 가능해야 실제 데이터가 표시됩니다.

`내 위치`는 GPS 좌표 자체를 임시 출조지로 적용합니다. 날씨·바람은 현재 좌표 기준, 물때는 가장 가까운 공식 관측소 기준으로 조회합니다. 웹 위치정보는 HTTPS 또는 `localhost`에서만 동작하므로 휴대폰에서 사설 IP의 HTTP 개발 주소로 접속할 때는 위치정보가 차단될 수 있습니다. 실제 모바일 테스트는 Expo 앱 또는 HTTPS 배포 주소를 사용합니다.

웹은 항상 API 게이트웨이를 통해 공공데이터와 카카오 REST API를 호출합니다. 서버 비밀키에는 `EXPO_PUBLIC_` 접두사를 사용하지 마세요. 지도 JavaScript 키, Supabase URL·anon key처럼 원래 브라우저 공개를 전제로 하는 값만 `EXPO_PUBLIC_`로 설정합니다.

## 프로덕션 빌드

```bash
npm run build:web
```

결과물은 `dist/`에 생성되며 PWA manifest, 서비스 워커, 아이콘이 함께 복사됩니다. 프로덕션 웹은 동일 도메인의 `/api/marine`, `/api/place-search` 서버리스 함수를 사용하고 API 실패 시 더미 날씨나 조석을 표시하지 않습니다.

## Vercel 배포

1. 새 Vercel 프로젝트에서 Root Directory를 `mobile`로 지정합니다.
2. Framework Preset은 `Other`, Build Command는 `npm run build:web`, Output Directory는 `dist`를 사용합니다.
3. `.env.example`의 서버 환경변수를 Vercel에 등록합니다.
4. `EXPO_PUBLIC_API_BASE_URL`은 웹과 API가 같은 프로젝트면 비워둡니다.
5. 카카오 JavaScript 키에는 실제 웹 도메인을 허용 도메인으로 등록합니다.

이미 클라이언트 번들에 포함되었던 공공데이터 및 카카오 REST 키는 첫 배포 전에 재발급하는 것을 권장합니다.

## 계정과 기록 동기화

Supabase 프로젝트를 만든 뒤 다음 값을 등록합니다.

```dotenv
EXPO_PUBLIC_SUPABASE_URL=
EXPO_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
```

Supabase SQL Editor에서 `supabase/schema.sql`을 한 번 실행하고 Authentication의 Site URL과 Redirect URL에 실제 웹 도메인을 등록합니다. RLS 정책으로 로그인 사용자는 본인 기록만 조회·수정·삭제할 수 있습니다.

현재 동기화 범위는 출조일, 출조지, 조과, 기상 스냅샷과 메모입니다. 사진 원본은 브라우저에만 저장되며, 사진 클라우드 저장은 다음 단계에서 Storage 버킷과 용량 정책을 정한 뒤 연결합니다.

## 웹 1차 기능

- 과거 30일~미래 30일 물때와 날짜 이동
- 단기·중기 날씨, 바람, 파고 및 바다낚시지수
- 지도·GPS·검색 기반 출조지 선택
- 관심 출조지 개수 제한 없이 저장
- 미래 날짜는 실제 출조기록과 분리된 `출조계획기록`으로 저장
- 웹 실행 시 10일 이내 모든 출조계획을 점검하고 풍속·파고 기준 초과 위험 경고와 브라우저 알림 표시
- 출조 다이어리 작성·수정·삭제와 로컬 우선 저장
- 선택형 이메일 로그인과 기록 클라우드 동기화
- 개인정보처리방침, 이용약관, 계정 삭제
- 서버 API 프록시, 캐시, 보안 응답 헤더, PWA 기본 구성

## 출시 전 확인

- `EXPO_PUBLIC_` 이름으로 공공데이터·카카오 REST 비밀키를 등록하지 않았는지 확인
- 실제 고객지원 이메일로 `EXPO_PUBLIC_SUPPORT_EMAIL` 변경
- 개인정보처리방침을 사업자 정보와 실제 보관기간에 맞게 법률 검토
- 실도메인 HTTPS, 카카오 허용 도메인, Supabase Redirect URL 설정
- 풍랑특보 등 공식 안전정보를 별도로 확인해야 한다는 고지 유지
- 브라우저·모바일 해상도에서 회원가입, 기록 삭제, API 장애 화면 점검
