# v003 위치 상황 연출 보완 — 2026-12-01

전체 화면 검수에서 보완이 필요했던 02·04·09·14·20·23·25번의 WebGL 후보를 제작했다. 당시 빌더의 `SIMUS_V003_EVENT_STAGING=1` 옵션과 로컬 `event-tests` 경로로 검수했다. 전시 위치 이벤트 승인 범위는 EXHIBITION_30이다.

2026-12-06 기본 WebGL 빌드에 09·14·20·23·25번 보완을 적용했다. 09·23번은 기존 바닥의 겹친 렌더 면을 분리했다. 20번은 잔디의 묘목과 주민을 함께 배치했고, 25번은 진열대의 상품을 집어 드는 동작을 연결했다. 비교 빌드가 필요하면 `SIMUS_V003_EVENT_STAGING=0`으로 실행할 수 있다.

| 상황 | 보완 내용 |
|---|---|
| 02 횡단 신호 | 기존 빨간 발광 재질을 사용한 상단 표시로 높은 추적 카메라에서도 신호 상태를 판독할 수 있게 했다. |
| 04 정류장 | 기존 대기선을 기준으로 대기 승객 두 명과 줄 앞쪽의 상대를 배치했다. |
| 09 지하철 | 캐노피 바닥과 진입 랜딩의 높이가 0.46801m로 같았다. 랜딩의 렌더 메시를 2.5cm 올렸다. |
| 14 하천 | 기존 병 모델을 둔치 산책로 가장자리에 모았다. 고정 주민은 애니메이션이 있는 시민으로 교체했다. |
| 20 나무심기 | 묘목·도구를 길 옆 잔디로 옮기고 양옆에 주민을 배치했다. 에디터에서 잔디 표면을 측정해 높이를 맞췄다. |
| 23 식당 | 건물 기초와 실내 바닥의 높이가 0.05000m로 같았다. 실내 바닥의 렌더 메시를 2.5cm 올렸다. |
| 25 가게 | 기존 상품 진열대 앞에 장면 상대 인물을 배치했다. |

[겹친 표면 높이 측정값](v003-event-staging-20261201/entry-surface-heights.txt)

첫 번째 후보에서 02의 신호 표시와 선택 흐름을 확인했다. 04·14·20에서는 대기 모션을 쓴 시민이 수평으로 나타났고, 09·23에서는 바닥 줄무늬가 남았다. 14 수면 쪽 병도 화면에서 판독하기 어려웠다. 두 번째 후보는 시민 모델의 자세 보정, 측정으로 찾은 렌더 면 분리, 둔치 쓰레기 배치를 적용한다. [첫 후보 관측](v003-event-staging-20261201/observations.json)

## 두 번째 후보 검수

로컬 참여 화면에서 7건 모두 상황 도착, 응답 제출, 결과 표시와 이동 재개를 확인했다.

- **02** 횡단 직전 적색 표시를 100%에서 확인했다. 촬영 시 반대편 접근로에 배경 버스가 보였다. [참여 화면](v003-event-staging-20261201/candidate-b/02-active.png)
- **09·23** 진입 바닥이 겹쳐 보이는 현상이 해소됐다. [지하철](v003-event-staging-20261201/candidate-b/09-active.png) · [식당 확대](v003-event-staging-20261201/candidate-b/23-uncovered.png)
- **20·25** 잔디 위 묘목과 주민, 진열대를 향한 인물을 확인했다. 25번은 배치와 동작으로 상황을 표현한다. [공원 확대](v003-event-staging-20261201/candidate-b/20-uncovered.png) · [가게](v003-event-staging-20261201/candidate-b/25-active.png)
- **04·14** 주민은 서 있지만 대기 자세가 과하게 굽었다. 정류장 표지판이 한 명을 가리고, 둔치의 병은 기본 배율에서 작게 보였다. [정류장](v003-event-staging-20261201/candidate-b/04-active.png) · [강변 확대](v003-event-staging-20261201/candidate-b/14-uncovered.png)

[상황별 결과](v003-event-staging-20261201/candidate-b/observations.json)

## 세 번째 후보 검수

04·14의 대기 주민에는 모듈형 캐릭터 자체의 `NEUTRAL_IDLE`을 적용했다. 04의 상대는 표지판 옆으로 옮겼고 14의 병 다섯 개는 크기와 간격을 늘렸다. 로컬 `event-tests` 빌드에 설치하고 1280×720 브라우저에서 확인했다.

- **04 정류장** 대기 주민이 자연스럽게 서 있고 상대가 표지판에 가리지 않는다. 응답 제출, 결과 표시, 이동 재개를 확인했다. [확대 화면](v003-event-staging-20261201/candidate-c/04-uncovered.png)
- **14 강변** 기본 배율에서 병 더미와 주민이 함께 보인다. 확대 시 병 다섯 개와 중립 대기 자세를 구분할 수 있다. 응답 제출, 결과 표시, 이동 재개를 확인했다. [기본 화면](v003-event-staging-20261201/candidate-c/14-active.png) · [확대 화면](v003-event-staging-20261201/candidate-c/14-uncovered.png)

Unity WebGL 빌드 성공, 후보의 디스크와 로컬 HTTP 파일 7개 해시 일치, 원본 씬 해시 일치, 웹 빌드 준비 및 브리지 테스트 4건 통과. 이번 검수는 로컬 브라우저에서 수행했다. [검수 기록](v003-event-staging-20261201/candidate-c/observations.json) · [후보 해시](v003-event-staging-20261201/candidate-c/hashes.json)

## 네 번째 후보 — EX02 횡단보도 (2026-12-02)

두 번째 후보의 선택 화면에서 반대편 접근로에 R01 버스가 보였다. 기존 양보 로직은 보행자의 횡단보도 점유를 기준으로 버스의 정차 시점을 결정했다. [수정 전 참여 화면](v003-event-staging-20261201/candidate-b/02-active.png)

참가자의 이동 스냅샷에 EXHIBITION_02 안내 상태가 들어오면, Unity는 CW00·CW03 주변 횡단 구간과 양쪽 접근로에 걸친 이동 차량의 표시를 끈다. 이 처리는 도착 전부터 결과 확인까지 적용된다. 결과를 확인하면 안내 상태가 해제되고 차량은 그 시점의 노선 위치에서 다시 보인다. 표시를 끈 동안에도 차량 이동, 정류장 정차, 차고 대기 시간이 진행된다.

### EX02 참여 화면

1280×720 Chrome의 `/participate`에서 새 시민 세 명으로 재현했다. 도시 연결 후 각각 0초·12초·61초에 시작했고 이동 속도는 1배·4배·4배였다. 세 번 모두 선택창이 열리기 전에 Unity iframe이 EX02 안내 스냅샷을 받았다. 선택창이 열릴 때 보이는 도로는 비어 있었고, 카메라가 따라온 뒤 적색 표시와 양쪽 접근로를 확인했다. 4배속에서는 선택창이 열린 직후 신호기가 화면 아래에 있었고 패널을 접어 도착 구도를 확인했다. [선택 화면](v003-event-staging-20261201/candidate-d/02-run-1-active.png) · [1차 전경](v003-event-staging-20261201/candidate-d/02-run-1-uncovered.png) · [2차 전경](v003-event-staging-20261201/candidate-d/02-run-2-uncovered.png) · [4배속 선택창 첫 화면](v003-event-staging-20261201/candidate-d/02-run-3-active.png) · [3차 64% 전경](v003-event-staging-20261201/candidate-d/02-run-3-wide.png)

세 번 모두 제출이 HTTP 201로 접수됐고 결과에 치안 +1이 표시됐다. 결과 확인은 HTTP 200으로 처리됐고, Unity가 보고한 캐릭터 위치는 확인 직후 1.44–1.84m 이동했다. [결과 화면](v003-event-staging-20261201/candidate-d/02-run-3-result.png) · [횡단 재개](v003-event-staging-20261201/candidate-d/02-run-3-crossing-resumed.png) · [재현 데이터](v003-event-staging-20261201/candidate-d/observations.json)

### EX04 정류장과 일반 교통

같은 시민이 EX02 결과를 확인한 뒤 EX04에 진입했다. 정류장 표지판과 대기선 옆의 주민들을 확인했고 선택 제출, 결과 표시, 이동 재개가 정상 처리됐다. Unity 차량 감사는 버스 노선 795개 자세와 세단 노선 654개 자세를 확인했다. 버스의 정류장 정차·차고 대기·정류장 재도착, 세단의 순환, 두 차량의 횡단보도 양보 후 출발이 통과했다. [04 선택 화면](v003-event-staging-20261201/candidate-d/04-run-3-active.png) · [04 결과와 대기 주민](v003-event-staging-20261201/candidate-d/04-run-3-result.png) · [차량 검사 기록](v003-event-staging-20261201/candidate-d/verification.txt)

별도 시민의 EX04 선택을 열어 둔 채 도시 연결 후 약 33초와 60초에 촬영했다. 대기 주민 옆 차로에 있던 버스가 같은 노선을 따라 화면 오른쪽으로 이동했다. [정류장 옆 버스](v003-event-staging-20261201/candidate-d/04-bus-at-stop.png) · [이동 중인 버스](v003-event-staging-20261201/candidate-d/04-bus-departing.png)

### 로컬 빌드와 원본 보존

Unity 6000.3.24f1에서 `SIMUS_V003_EVENT_STAGING=1`로 빌드해 로컬 `event-tests`에 설치했다. 후보 7개 파일의 빌드 출력·설치본·HTTP 응답 SHA-256이 모두 일치했다. CityMasterplan_v003 원본 씬 및 EventPlaces 씬과 기본 전시 WebGL 7개 파일은 작업 전후 SHA-256이 일치했다. 웹 브리지·빌드 준비 테스트 4건, TypeScript 타입 검사, 에셋 카탈로그 갱신 및 `--check`가 통과했다. 전시 위치 이벤트 승인 범위는 EXHIBITION_30이다. [빌드 매니페스트](v003-event-staging-20261201/candidate-d/build.json) · [후보 해시](v003-event-staging-20261201/candidate-d/hashes.json) · [빌드 및 보존 검사](v003-event-staging-20261201/candidate-d/verification.txt)
