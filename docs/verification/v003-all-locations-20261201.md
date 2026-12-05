# v003 전체 상황 화면 검수 — 2026-12-01

**12월 1일 검수에서는 30개 상황 모두 실제 UI의 도착/정지·선택·결과·확인 후 이동 재개를 확인했다. 당시 화면 판정은 23개 통과, 7개 보완 필요였다.** 12·26번은 현재 위치에서 시작한다. 전시 승인된 위치 이벤트는 계속 `EXHIBITION_30`뿐이다.

29번 직후 30번의 지연을 재현하고 수정한 뒤 수행한 개별 검수는 [12월 2일 상황·트리거 재검수](v003-situation-trigger-recheck-20261202.md)에 기록했다.

## 2026-12-02 결과 화면 재검수

- 아래 **RESULT 01~30 전체**는 12월 1일 WebGL에서 찍은 상황별 선택 직후 화면이다. 현재 기본 WebGL은 당시 [실행본 고정 해시](v003-location-play-20261201/remaining/runtime/runtime-lock.json)와 7개 중 6개 파일이 다르다. 같은 `map_version`에서도 당시 RESULT 캡처 30개는 현재 빌드의 화면 근거로 만료됐다.
- `a4da44b`의 실시간 도시 배경은 회차가 확정되고 v003 도시 상태가 있는 `/result/[id]` 리포트에 적용된다. 리포트는 회차 최종 도시 상태로 WebGL을 초기화하고 첫 결과 프레임을 받은 뒤 표시한다. 아래 관측표의 RESULT는 `/v003-test`의 참여 도시와 선택별 변화량이다. 최종 리포트는 회차 단위로 검수한다.
- 기본 실행 파일은 `a4da44b` 이후 추가 교체가 없었다. `a3e0dfb`가 HTML·빌드 manifest·브리지의 고정값을 실제 파일에 맞췄다. 현재 고정값 기준 디스크 및 로컬 HTTP 7/7 일치. 이후 상황 연출 빌드 B/C의 캡처는 [로컬 후보 검수](v003-event-staging-20261201.md)에 있다.
- **현재 기본 빌드의 RESULT 30/30을 로컬 Chrome에서 다시 확인했다.** 원래 문항과 경로를 사용했고, UI에서 첫 선택지를 제출한 뒤 표시된 행복·치안·청결 변화량을 API와 대조했다. RESULT 동안 정지 상태와 확인 후 이동 상태를 확인했다. 30번은 다른 상황 뒤 테스트 API로 시작한 첫 시도에서 110초 안에 선택 화면이 나타나지 않았다. 새 시민으로 정상 UI 시작 버튼을 눌러 도착·결과·확인까지 재검수했다. [30번 결과](v003-result-review-20261202/events/30-result.png)
- 기본 빌드의 RESULT 02 화면에서는 적색 신호를 판독하기 어려웠다. 04에서는 대기 줄 인물을 식별할 수 없었고, 14에서는 고정 시민의 팔 벌린 자세가 보였으며, 20에서는 도로 옆 묘목이 보였다. 12월 1일 연출 보완 7건은 기본 빌드의 별도 인수 항목으로 유지한다.
- 실제 격리 회차에서도 응답한 시민의 최종 리포트를 확인했다. 최종 결과 API가 반환한 도시 버전과 Unity의 `RESULT_FRAME` 버전이 일치했고, 리포트를 접으면 도시가 보였다. 결과 API의 전체 문항 수 31개에는 회차 시작 시 생성되는 공통 인사 이벤트 1개가 포함된다. [리포트](v003-result-review-20261202/finalized-scored-report.png) · [도시](v003-result-review-20261202/finalized-scored-city.png) · [응답 및 브리지 관측](v003-result-review-20261202/finalized-scored.json)
- 최종 리포트의 데스크톱·모바일 에뮬레이션은 실제 WebGL과 결과 API 테스트 데이터를 사용했다. 첫 결과 프레임 이후 리포트 표시, 카메라 조작, 리포트 접기·다시 열기와 스크롤 복원, 모바일 로딩 오류 후 재시도를 확인했다. [데스크톱](v003-result-review-20261202/fixture-desktop-report.png) · [모바일](v003-result-review-20261202/fixture-mobile-report.png)
- [12월 2일 재검수 상태](v003-result-review-20261202/status.json) · [상황별 관측](v003-result-review-20261202/event-observations.json) · [현재 실행본 고정 해시](v003-result-review-20261202/runtime-lock.json)

## 검수 중 수정한 이동 지연

기존 NPC 회피가 화면 이동을 2.8m/s로 제한해 로컬 4배속 서버 경로보다 느리게 움직였다. 03번 문항이 열린 뒤에도 참가자가 여러 구역을 뒤늦게 통과하는 모습을 관측했다. 회피 속도 상한에 서버 경로 속도와 따라잡기 여유를 반영하고, 서버 정지 투영을 받을 때 회피 내부 위치를 같은 좌표로 맞췄다. 정면 교행·몸체 분리 동작을 유지하며 서버 경로·시계·판정 좌표와 원본 씬은 변경하지 않았다.

- 변경: `NpcSeparation.SpeedLimit`, `NpcCrowdAvoidance.ApplyServerPose`, `WebCityBridge`의 경로 속도 전달.
- Unity 이동 22개 + 카메라/역할 재질 14개 = **36/36 통과**. 4배속 지속 이동(30fps·저프레임)과 대화 정지 좌표 동기화 검사를 추가했다. [XML](v003-location-play-20261201/remaining/runtime/unity-tests.xml).
- 새 WebGL 빌드 성공. 기본 경로와 event-tests에 반영했고 **7개 파일 디스크·HTTP 해시 검증 통과**. [고정 해시](v003-location-play-20261201/remaining/runtime/runtime-lock.json), [빌드 로그](v003-location-play-20261201/remaining/runtime/build.log), [manifest](v003-location-play-20261201/remaining/runtime/build.json), [소스 해시](v003-location-play-20261201/remaining/runtime/source-hashes.json).
- 웹 회귀 **22/22**, 기본 광장 경로 물리 검사 통과. [검사 상태](v003-location-play-20261201/remaining/runtime/checks.json), [물리 검사](v003-location-play-20261201/remaining/runtime/physics.json). 이번 변경 이후 API 30개 스위트는 재실행하지 않았다. 기존 API 30/30 근거와 이번 실제 UI 30개 결과를 구분한다.

## 12월 1일 화면 보완 목록

| 상황 | 실제 관측 | 후속 작업 |
|---|---|---|
| 02 | 신호등이 뒤·위에서 보여 빨간 렌즈를 읽을 수 없음 | 신호 상태를 볼 수 있는 카메라/소품 방향 검토 |
| 04 | 정류장·벤치·대기선은 보이지만 새치기 상대/대기 줄 인물은 보이지 않음 | 문항에 맞는 상대 인물 연출 |
| 09·23 | 역·식당 입구 바닥에 잔줄무늬가 보임 | 겹친 면 또는 깊이 정밀도 문제인지 조사. 원인은 아직 확정하지 않음 |
| 14 | 하천 쓰레기 식별 어려움, 고정 시민 2명의 팔 벌린 자세 | 쓰레기 가시성 및 고정 인물 자세 보완 |
| 20 | 묘목·흙·도구는 있으나 도로 옆이며 함께 심는 주민은 보이지 않음 | 공원/주민 문항과 장소·인물 연출 정합성 검토 |
| 25 | 진열 상품은 있으나 훔치는 상대 인물은 보이지 않음 | 상대 인물 연출 보완 |

이 항목들은 화면 품질 검토 결과이며, 인물이 실제 자산에 존재하지 않는다는 단정은 아니다. 원본 씬 승인/좌표를 임의로 변경하지 않았다.

## 전체 관측표

| 번호 | 상황 | 12월 1일 화면 판정 | 12월 1일 캡처 | 12월 2일 기본 빌드 RESULT |
|---|---|---|---|---|
| 01 | 길에 쓰레기가 떨어져 있다 | 통과 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/01-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/01-result.png) | [RESULT](v003-result-review-20261202/events/01-result.png) |
| 02 | 빨간불인데 차가 한 대도 없다 | 보완 필요 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/02-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/02-result.png) | [RESULT](v003-result-review-20261202/events/02-result.png) |
| 03 | 누군가 지갑을 떨어뜨렸다 | 통과 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/03-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/03-result.png) | [RESULT](v003-result-review-20261202/events/03-result.png) |
| 04 | 버스 정류장에서 누군가 새치기한다 | 보완 필요 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/04-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/04-result.png) | [RESULT](v003-result-review-20261202/events/04-result.png) |
| 05 | 길을 잃은 아이가 울고 있다 | 통과 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/05-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/05-result.png) | [RESULT](v003-result-review-20261202/events/05-result.png) |
| 06 | 공원에서 누군가 큰 소리로 음악을 틀고 있다 | 통과 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/06-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/06-result.png) | [RESULT](v003-result-review-20261202/events/06-result.png) |
| 07 | 불법 주차된 차 때문에 통행이 어렵다 | 통과 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/07-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/07-result.png) | [RESULT](v003-result-review-20261202/events/07-result.png) |
| 08 | 카페 직원이 거스름돈을 더 줬다 | 통과 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/08-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/08-result.png) | [RESULT](v003-result-review-20261202/events/08-result.png) |
| 09 | 지하철에서 자리가 하나 났다 | 보완 필요 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/09-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/09-result.png) | [RESULT](v003-result-review-20261202/events/09-result.png) |
| 10 | 친구가 시험에서 부정행위를 하자고 한다 | 통과 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/10-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/10-result.png) | [RESULT](v003-result-review-20261202/events/10-result.png) |
| 11 | 분리수거장이 엉망이다 | 통과 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/11-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/11-result.png) | [RESULT](v003-result-review-20261202/events/11-result.png) |
| 12 | 가까운 거리에 이동해야 한다 | 통과 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/12-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/12-result.png) | [RESULT](v003-result-review-20261202/events/12-result.png) |
| 13 | 꽃밭에 들어가면 사진이 잘 나올 것 같다 | 통과 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/13-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/13-result.png) | [RESULT](v003-result-review-20261202/events/13-result.png) |
| 14 | 동네 하천에 쓰레기가 쌓여 있다 | 보완 필요 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/14-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/14-result.png) | [RESULT](v003-result-review-20261202/events/14-result.png) |
| 15 | 일회용품과 다회용품 중 선택할 수 있다 | 통과 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/15-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/15-result.png) | [RESULT](v003-result-review-20261202/events/15-result.png) |
| 16 | 이웃이 무거운 짐을 들고 있다 | 통과 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/16-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/16-result.png) | [RESULT](v003-result-review-20261202/events/16-result.png) |
| 17 | 동네 축제 자원봉사자를 모집한다 | 통과 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/17-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/17-result.png) | [RESULT](v003-result-review-20261202/events/17-result.png) |
| 18 | 길고양이에게 먹이를 주고 싶다 | 통과 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/18-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/18-result.png) | [RESULT](v003-result-review-20261202/events/18-result.png) |
| 19 | 공용 화장실 바닥에 휴지가 떨어져 있다 | 통과 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/19-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/19-result.png) | [RESULT](v003-result-review-20261202/events/19-result.png) |
| 20 | 주민들이 공원에 나무를 심고 있다 | 보완 필요 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/20-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/20-result.png) | [RESULT](v003-result-review-20261202/events/20-result.png) |
| 21 | 길거리에서 두 사람이 싸우고 있다 | 통과 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/21-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/21-result.png) | [RESULT](v003-result-review-20261202/events/21-result.png) |
| 22 | 친구가 다른 사람의 비밀을 알려줬다 | 통과 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/22-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/22-result.png) | [RESULT](v003-result-review-20261202/events/22-result.png) |
| 23 | 식당에서 주문하지 않은 비싼 음식이 나왔다 | 보완 필요 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/23-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/23-result.png) | [RESULT](v003-result-review-20261202/events/23-result.png) |
| 24 | 공원 금지구역을 지나가면 지름길이다 | 통과 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/24-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/24-result.png) | [RESULT](v003-result-review-20261202/events/24-result.png) |
| 25 | 가게에서 누군가 물건을 훔치는 걸 봤다 | 보완 필요 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/25-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/25-result.png) | [RESULT](v003-result-review-20261202/events/25-result.png) |
| 26 | 갑자기 정전이 발생했다 | 통과 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/26-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/26-result.png) | [RESULT](v003-result-review-20261202/events/26-result.png) |
| 27 | 폭우로 도로 일부가 침수됐다 | 통과 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/27-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/27-result.png) | [RESULT](v003-result-review-20261202/events/27-result.png) |
| 28 | 행사 때문에 도로가 통제됐다 | 통과 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/28-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/28-result.png) | [RESULT](v003-result-review-20261202/events/28-result.png) |
| 29 | 화재경보가 울렸는데 불은 보이지 않는다 | 통과 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/29-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/29-result.png) | [RESULT](v003-result-review-20261202/events/29-result.png) |
| 30 | 도시 광장에서 정체불명의 상자를 발견했다 | 통과 | [ACTIVE](v003-location-play-20261201/remaining/post-speed-fix/30-active.png) · [RESULT](v003-location-play-20261201/remaining/post-speed-fix/30-result.png) | [RESULT](v003-result-review-20261202/events/30-result.png) |

각 행은 선택·결과·확인까지 실제 UI에서 진행했다. [전체 관측 JSON](v003-location-play-20261201/remaining/post-speed-fix/observations.json)에는 상황 번호·실제 UI 제목·시작/관측/확인 시각·검수 메모를 저장했다. 시각은 조작/관측 시각이며 성능 벤치마크나 정확한 도착 지연으로 해석하지 않는다.

추가 화면: [14 하천 패널 접기](v003-location-play-20261201/remaining/post-speed-fix/14-uncovered.png), [24 울타리](v003-location-play-20261201/remaining/post-speed-fix/24-uncovered.png), [27 침수 전체](v003-location-play-20261201/remaining/post-speed-fix/27-uncovered.png). 건물 입장형 08·09·10·15·19·23·29는 도착 뒤 의도된 캐릭터 숨김을 확인하고, 별도의 `NN-return.png`에서 확인 후 캐릭터 재표시를 관측했다. 실내 장면을 생성했다는 의미는 아니다. 06 음악·29 경보의 소리는 확인하지 않았다.

## 범위와 남은 검사

동일 로컬 격리 DB에서 두 검수 시민을 사용했다. 첫 시민의 이전 01·02번 답변을 보존한 채 새 빌드로 03~30번을 진행했고, 두 번째 시민으로 01·02번을 새 빌드에서 재검수했다. 원본 30문항/91선택지·서버 시계·경로를 테스트 편의상 변경하지 않았다. 기본 배율과 필요 시 244% 확대 및 패널 접기를 사용했다. 실물 휴대폰 성능·운영 부하·오디오·전체 접근 동선의 매 프레임 가림·전시 승인은 이 검수 범위 밖이다.

수정 전 01~03번의 [관측](v003-location-play-20261201/remaining/observations.json)과 [문제 근거](v003-location-play-20261201/remaining/03-before-speed-fix.png)는 보존하며 최종 통과 집계에 포함하지 않는다. 이번 화면 검수에 사용한 실행본의 해시는 `remaining/runtime/runtime-lock.json`에 기록했다. 이후 결과 화면 변경 커밋 `a4da44b`가 기본 WebGL을 갱신했다. 위 화면 검수 결과는 해당 갱신 이전 빌드에 해당한다.
