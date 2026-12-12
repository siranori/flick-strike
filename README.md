# FLICK/STRIKE

**한국어** · [English](README.en.md)

**OpenAI Game Builders Seoul 2026 Track 1 본선 진출작 · 팀 FLICKER**

[공식 본선 진출작 발표](https://openaigame2026.com/ko/news/shortlisted-teams)

휴대폰 기울기 또는 마우스로 네온 볼을 조작해 8방향 큐브를 타격하고, 움직이는 링과 벽을 돌파하는 음악 연동 3D 리듬 액션 게임입니다. 센서를 사용할 수 없을 때는 화면 스와이프와 방향키로도 플레이할 수 있습니다.

- [공개 게임](https://flick-slice-rhythm.every.chatgpt.site/)
- [75초 실제 모바일 플레이 데모](https://flick-slice-rhythm.every.chatgpt.site/flick-strike-demo.mp4)

## 플레이 화면

![FLICK/STRIKE 실제 플레이: 큐브 타격 효과, 벽 회피, 링 통과](docs/gameplay.gif)

## 제작 도구

- **Suno** — 게임에 수록된 네 곡을 제작했습니다. FLICK STRIKE, NEON COLLISION, MOONSTEP, CHASING THE SIGNAL.

## 현재 게임 규칙

- 방향은 위·아래·왼쪽·오른쪽과 네 대각선까지 여덟 가지입니다.
- 대각선 객체는 정육면체 전체가 ±45도로 비틀어져 나타나며 충돌 면과 광면도 같은 좌표계로 회전합니다.
- 반투명 벽은 열린 반대편 또는 1/4 크기의 대각선 공간으로 공을 옮겨 피해야 합니다.
- 연속 링은 중앙 또는 3×3 경로를 따라 등장하며, 7개 중 5개 이상을 통과해야 합니다.
- 화살표 입력은 충돌 면을 향하도록 의도적으로 반전되어 있습니다.
- 정육면체는 먼 중앙에서 시작해 다가오면서 방향별 바깥쪽 경로로 퍼지고, 화면 밖까지 진행합니다.
- 판정은 화면에 실제 투영된 정육면체 면과 공 외곽선의 원-다각형 접촉 계산을 사용합니다.
- 정육면체를 맞히면 짧은 타격 변형과 함께 기존 진행 방향을 이어받아 화면 쪽으로 날아간 뒤 화면 밖에서 사라집니다.
- 자동 센서 판정은 보정된 최신 센서 샘플과 화면에 제시된 광면 프레임이 모두 있을 때만 허용됩니다.
- 꼬리 달린 구형 객체와 공의 혜성 꼬리는 현재 비활성화된 상태입니다.

## 조작

- 모바일: 기기를 처음 든 각도를 기준으로 상하좌우·대각선 방향으로 기울입니다. 센서 권한이 없으면 화면을 스와이프합니다.
- 데스크톱: 마우스로 네온 볼을 움직이거나 방향키를 사용합니다. `Esc`로 일시정지와 재개를 전환할 수 있습니다.

## 보존해야 할 기준값

- 판정 시작: `0.72`
- 퍼펙트 및 최대 광량: `0.98`
- 판정 종료: `1.08`
- 화면 이탈 완료: `1.22`
- 큐브 깊이: `-3000 → 0 → 820`
- 벽 깊이: `-3400 → 0 → 820`

광면과 정육면체 발광은 같은 판정 구간과 퍼펙트 지점을 공유합니다. 객체 속도나 위 기준값을 변경하려면 실제 플레이 요구와 회귀 테스트를 함께 갱신해야 합니다.

## 개발과 검증

Node.js `>=22.13.0`이 필요합니다.

```bash
npm ci
npm run dev
npm test
npm run lint
```

`npm test`는 프로덕션 빌드, 엄격한 클라이언트 타입 검사, 판정 수학·렌더 소스·모바일 번들 예산 회귀 테스트를 차례로 실행합니다.

디버그 포트 `9223`으로 실행 중인 Chrome이 있으면 공개판 E2E 감사도 재현할 수 있습니다. 자동화가 프로그램으로 누른 게임 시작에서도 음악 진행을 검증하므로, 격리 프로필과 자동재생 허용 플래그를 함께 사용합니다.

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --remote-debugging-port=9223 \
  --user-data-dir=/tmp/flick-strike-audit-profile \
  --autoplay-policy=no-user-gesture-required \
  --no-first-run about:blank
```

```bash
npm run audit:public       # 공개 첫 화면 성능·오류
npm run audit:assets       # 공개 접근·보안 헤더·배포 자산 해시
npm run audit:concurrency  # 페이지·음원 제한 동시 접속 응답
npm run audit:submission-media # 제출 썸네일 규격·데모 브라우저 재생
npm run audit:flows        # 네 곡 시작·일시정지·메뉴 정리
npm run audit:recovery     # 저성능 보호 모드 진입·자동 복구
npm run audit:buffering    # 음악 버퍼링 중 시간축 정지·복구
npm run audit:lifecycle    # 탭 숨김·복귀와 효과음·시간축 정리
npm run audit:tutorial-sfx # 튜토리얼 전 효과음 디코딩·재생·종료
npm run audit:responsive   # 세로·가로·소형 화면 배치와 스크롤
npm run audit:sensor       # 기기 방향 8방향·중단 중 터치 대체·재연결
SENSOR_AUDIT_WIDTH=402 SENSOR_AUDIT_HEIGHT=874 npm run audit:sensor # iPhone 16 Pro 크기 센서 흐름
npm run audit:sensor-fallback # 센서 권한 거절 뒤 스와이프 대체 조작
FALLBACK_AUDIT_WIDTH=320 FALLBACK_AUDIT_HEIGHT=568 npm run audit:sensor-fallback # 소형 모바일 대체 조작
npm run audit:input-lifecycle # 카운트다운·실제 화면 회전·정지·앱 전환 센서/음악 복구
npm run audit:touch        # 터치만으로 튜토리얼 완주
TOUCH_AUDIT_WIDTH=320 TOUCH_AUDIT_HEIGHT=568 npm run audit:touch # 소형 모바일 실제 터치 완주
npm run audit:mouse        # 마우스만으로 튜토리얼 완주
npm run audit:track-sfx    # 네 곡 각각의 실제 타격음
npm run audit:track-end    # 네 곡의 지정 종료·결과·생성 중단
npm run audit:install      # 설치형 웹앱 매니페스트·아이콘
npm run audit:keyboard     # 키보드 전용 메뉴·일시정지 흐름
npm run audit:a11y        # 접근성 트리·모달 포커스
npm run audit:reduced-motion # 동작 줄이기 모드·게임 진행
npm run audit:ring-continuity # 대기 링→활성 링 전환의 위치·크기 연속성
RING_CPU_THROTTLE=4 npm run audit:ring-continuity # 모바일 CPU 부하에서 링 연속성
npm run audit:session-stress # 튜토리얼→게임→재시작 반복 세션과 첫 타격 효과 정리
npm run audit:reload       # 타격 연출 중 새로고침·최초 타격 중복 방지
npm run audit:reentrancy   # 시작·재시작·튜토리얼 연타의 중복 실행 차단
npm run audit:mobile-performance # 4배 CPU 감속·느린 4G 모바일 프레임·누적
MOBILE_PERF_TRACK_TITLE=MOONSTEP npm run audit:mobile-performance # 링 중심 곡 성능
npm run audit:density      # 최상 난이도 객체·메모리·효과음 누적 압박
DENSITY_TRACK_TITLE="CHASING THE SIGNAL" DENSITY_LEVEL=1 DENSITY_STOP_ON_RESULT=1 DENSITY_EXPECT_OUTCOME="TRACK CLEAR" DENSITY_AUDIT_MS=315000 npm run audit:density # 원하는 곡 실제 조작 완주
DENSITY_TRACK_TITLE=MOONSTEP DENSITY_LEVEL=4 DENSITY_REQUIRE_MOVING_TUNNEL_CLEAR=1 npm run audit:density # 이동 링 실제 추적·통과
DENSITY_TRACK_TITLE="CHASING THE SIGNAL" DENSITY_LEVEL=4 DENSITY_REQUIRE_QUARTER_WALL_DODGE=1 npm run audit:density # 1/4 벽의 열린 모서리 실제 회피
npm run audit:release      # 위 운영 검사를 제출 전 한 번에 실행
```
