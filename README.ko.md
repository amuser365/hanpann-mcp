# Hanpann Creator MCP

**게임을 만들고, 플레이어를 만나는 곳으로.**

[English](./README.md) · [한판](https://www.hanpann.com/) · [MCP 연결](./docs/CLIENT_SETUP.md) · [로드맵](./ROADMAP.md)

Hanpann Creator는 AI 코딩 도구와 함께 한판 규격의 브라우저 게임을 만들고 검사·미리보기·테스트·패키징하는 로컬 제작 도구다. 이 저장소에는 제작 도구와 최소 SDK 개발 작업공간을 공개한다. 한판 본체의 비공개 저장소는 필요하지 않다.

혼자 게임을 만드는 사람에게는 개발 이후의 배포와 홍보도 큰 일이다. 한판은 **직접 서버를 운영하지 않아도 검수 후 공유 가능한 게임 페이지와 플레이 통계를 얻는 플랫폼**을 목표로 한다. 게임이 플레이어를 만나고, 제작자가 반응을 보며 개선하는 흐름을 만들고자 한다.

현재 제공하는 것은 로컬 제작과 패키징이다. 게임 제출·검수·호스팅·제작자 통계는 다음 플랫폼 개발 범위다. 추후 플랫폼 광고 연동과 제작자 수익 배분도 계획하고 있다. 현재 수익 배분 프로그램과 비율은 확정되지 않았으며 방문자 수나 수익을 보장하지 않는다.

## 시작하기

Node.js 22.12 이상에서:

```bash
git clone https://github.com/amuser365/hanpann-mcp.git
cd hanpann-mcp
npm install
npm run build
npm run sdk:create -- my-first-game "My First Game"
npm run sdk:preview -- my-first-game
```

기본 스타터는 탭 게임이다. AI 코딩 도구와 함께 Engine/UI 계약을 지키며 원하는 게임의 규칙·디자인·테스트를 구현한다. 범용 게임 엔진이나 모든 장르의 완성 게임을 즉시 제공하는 서비스는 아니다.

```bash
npm run sdk:check -- my-first-game
npm run sdk:test -- my-first-game
npm run sdk:package -- my-first-game
```

결과는 `output/sdk-packages/` 아래에만 생성한다. 자동 업로드·등록·게시는 하지 않는다.

## MCP 도구

| 도구 | 역할 |
|---|---|
| `hanpann_catalog` | SDK·템플릿·게임 목록 조회 |
| `hanpann_create_game` | 기존 게임을 덮어쓰지 않는 스타터 생성 |
| `hanpann_validate` | manifest 동기화 및 SDK 구조 검사 |
| `hanpann_preview` | 미리보기 경로 준비 또는 로컬 서버 시작 |
| `hanpann_test` | 검사와 게임 테스트 실행 |
| `hanpann_package` | SHA-256 체크섬을 포함한 로컬 패키지 생성 |

Claude Code·Cursor 설정은 [연결 가이드](./docs/CLIENT_SETUP.md)를 참고한다. SDK는 1.0.0, MCP 서버는 0.2.1이다. `hanpann-mcp@0.2.0`은 [npm에 공개되어 있고](https://www.npmjs.com/package/hanpann-mcp) 공개 대상 버전은 `hanpann-mcp@0.2.1`이다. 0.2.1이 npm에 보이면 `HANPANN_ROOT`를 SDK 작업공간으로 지정하고 `npx -y hanpann-mcp@0.2.1`으로 연결한다. 실제 호스트 앱의 승인·호출과 브라우저 렌더링은 별도로 확인한다. Windows에서는 이 저장소 안에서 `npx`를 실행하지 않는다. 패키지 이름이 같아 빌드되지 않은 로컬 패키지를 찾고 서버가 바로 종료된다. `cmd /c "cd /d %TEMP% && npx -y hanpann-mcp@0.2.1"` 또는 빌드된 실행 파일을 사용한다.

## 한판으로 이어지는 방향

현재: 게임 생성 → 미리보기 → 검사·테스트 → 로컬 패키지.

다음: 패키지 제출 → 격리 스테이징 → 사람 검수 → 공유 가능한 게임 페이지 → 플레이 통계·개선.

이후: 플레이어 유입·발견 기능 개선, 플랫폼 광고 연동, 제작자별 수익 집계와 정산. CrazyGames와 Poki의 웹 게임 유통 모델을 참고하되, 현재 한판의 구현 범위와 이용자 규모에 맞춰 단계적으로 개발한다. 두 플랫폼과 제휴한 서비스는 아니다.

## 공개 범위와 이용

이 저장소의 제작 도구·템플릿·최소 SDK 작업공간은 MIT로 공개한다. 한판의 운영 서비스, 기존 개별 게임, 인증·사용자 데이터·광고·정산 시스템은 포함하지 않는다. 도구의 MIT 라이선스와 제작자가 만드는 게임의 권리는 구분한다. 도구를 사용했다고 게임의 저작권이 한판으로 이전되거나 원본 게임을 공개해야 하는 것은 아니다. 재사용한 도구 코드의 고지는 유지하고 외부 에셋의 라이선스는 별도로 확인한다. 향후 게임 호스팅·수익화 참여 조건은 별도로 마련한다.

로컬 테스트와 미리보기는 게임 코드를 실행한다. 구조 검사와 기록 격리는 악성 코드를 차단하는 보안 샌드박스가 아니므로 신뢰하는 프로젝트에서 사용한다.
