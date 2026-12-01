# v003 NPC 교행 회피 수정 — 2026-12-01

서버 경로를 매 프레임 Transform에 직접 적용하고 NPC Collider를 제거하던 WebCityBridge에는 NPC 간 회피가 없었다. 참가자·공개 시민·이벤트 NPC와 TestNpcPatrol에 NpcCrowdAvoidance를 연결했다. 모든 경로 Update가 끝난 뒤, 접지와 카메라 추적 전에 화면상의 NPC 위치를 함께 계산한다.

- NPC 반경은 0.32m이며, 정면 교행에서는 진행 방향 오른쪽으로 비켜간다. 겹치는 몸체는 수평면에서 분리한다.
- 정지한 이벤트 NPC에게 이동 중인 NPC가 양보한다. 숨겨진 NPC는 제외하고 비활성화·삭제 시 등록을 해제한다.
- 이동을 최대 0.02초 단위로 나누어 저프레임에서 서로 위치를 바꾸며 통과하는 현상을 방지한다. 회피 후 원래 경로를 따라잡는 속도는 최대 2.8m/s다.
- 서버 경로·시간·상황 판정 좌표는 변경하지 않는다. 화면상 우회 위치와 서버 기준 위치는 다를 수 있다. 이 수정은 NavMesh 기반 환경 장애물 회피를 추가하지 않는다.

## 검증

Unity 6000.3.24f1 격리 프로젝트 `/tmp/simus_v003_npc_validation`에서 NPC 이동 EditMode 테스트 **19/19 통과**. 정면 교행, 교차 이동, 0.2초 프레임, 정지 NPC 우회, 동일 지점 생성, 다른 층 제외, 원래 보행 속도 보존, 런타임 등록과 숨김 제외, 기존 서버 경로·정지·접지 계약을 검사했다. [테스트 결과](v003-npc-avoidance-20261201/editmode-results.xml).

v003 기본 경로의 저장 씬 표면·캡슐 충돌 검사도 통과했다. [경로 물리 검사](v003-npc-avoidance-20261201/route-physics.json). 이는 우회 동선 전체의 환경 충돌 검사나 실제 브라우저 다중 NPC 화면 인수를 대신하지 않는다.

재생성한 WebGL을 격리된 Chrome에서 실행하여 READY/BOUND, 중복 INIT, 숨김·복귀, 정지, 지도·회차 불일치 거부, 재연결, DISPOSE 검사를 통과했다. 페이지·콘솔 오류는 없었으며 도시와 두 NPC의 렌더링을 확인했다. [화면](v003-npc-avoidance-20261201/chrome-webgl.png) · [빌드 결과와 적용 파일 SHA-256](v003-npc-avoidance-20261201/build-validation.json).

수정된 산출물은 `web/public/unity/city-masterplan-v003-local-v1/Build/` 및 `event-tests/Build/`에 함께 반영했다. 초기 디스크 부족으로 손상된 빌드는 적용하지 않았으며, 플레이어 데이터 캐시를 제거한 뒤 다시 생성한 직렬화 오류 없는 빌드만 사용했다.
