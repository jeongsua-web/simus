# v003 위치 상황 렌더링 후속 검증 — 2026-12-01

**최신 상태: 새 WebGL 빌드·대표 위치 화면 검수·기본 런타임 반영 완료.** 아래 디스크 부족 기록은 이전 실패 이력이다. 최종 빌드에서는 직렬화 오류가 없었으며 원본 씬 해시를 유지했다. 전시 승인된 위치 이벤트는 계속 `EXHIBITION_30`뿐이다.

## 최종 후속 결과

별도 NPC 회피 작업의 성공 빌드에서 아이와 운반자가 여전히 수평으로 누운 것을 실제 화면으로 확인했다. 빌드 시 축 보정만으로 완료 처리하지 않고, `EncounterUpright`를 추가해 애니메이션 평가 뒤 시각 부모의 수평 축을 복구한다. 정상 기울임 자세는 유지하고 Generic 고양이는 보정 대상에서 제외한다. 씬 재로딩·활성 복제본에 수평 회전을 주고 복구하는 검사까지 Unity **14/14**, 웹 회귀 **22/22**, 타입·변경 파일 lint가 통과했다. [최종 Unity XML](v003-location-play-20261201/final/unity-tests.xml).

이동하는 만남 NPC가 ACTIVE/RESULT 중에도 계속 걸어 화면 밖으로 나가던 문제도 수정했다. 참가자와 동일한 상황 시작 시각의 위치에서 멈추고, 확인 시 안내 상태와 함께 제거한다. 서버 경로·판정 위치·시계는 변경하지 않았다. 두 명 만남 상황의 개별 시간차도 유지한다.

| 실제 화면 | 최종 확인 |
|---|---|
| 아이 05 | 노랑/파랑 재질, 머리가 발 위에 있는 직립 자세와 참가자 대비 크기. [화면](v003-location-play-20261201/final/road/5-after-upright.png) |
| 운반자 16 | 상자를 앞에 들고 두 발로 선 자세, 정상 재질, 대화 중 만남 위치 정지. [화면](v003-location-play-20261201/final/16-after-upright.png) |
| 고양이 18 | 검정/흰색 재질과 자연스러운 사족 자세, 만남 중 정지. [화면](v003-location-play-20261201/final/18-cat-detail.png) |
| 도로 통제 28 | 횡단 구간의 빨강/흰색 바리케이드와 그 앞 참가자 정지. [화면](v003-location-play-20261201/final/road/28-barriers.png) |

네 상황 모두 선택·RESULT·확인 후 이동 재개를 실제 UI에서 확인했다. [역할 관측 기록](v003-location-play-20261201/final/observations.json), [아이·도로 관측 기록](v003-location-play-20261201/final/road/observations.json). 첫 기록에는 이전 빌드의 아이 FAIL도 보존하며 최종 PASS와 구분한다. 침수 27번의 비·물 영역은 직립 보정 전 빌드에서 관측했다([화면](v003-location-play-20261201/final/road/27-rain-and-water.png)). 카페 08번은 아래 중간 후보 검증이며, 30개 위치 전체의 최종 화면 인수를 의미하지 않는다.

최종 런타임을 기본 경로와 event-tests에 반영하고 파일명 참조를 통일했다. 기본 실행본의 **7개 파일 디스크 및 HTTP SHA-256 검증 PASS**. [고정 해시](v003-location-play-20261201/final/runtime-lock.json), [빌드 manifest](v003-location-play-20261201/final/build.json), [물리 검사](v003-location-play-20261201/final/physics.json), [소스 해시](v003-location-play-20261201/final/source-hashes.json), [성공 빌드 로그](v003-location-play-20261201/final/build.log). 에셋 목록 갱신과 검사도 오류 0건이다.

**최종 실제 API/DB 30/30 통과, 실패 0건.** 이동·도착·정지·응답 멱등성·도시 반영·확인 재개에 더해, 6개 만남 상황 모두 상대 NPC의 ACTIVE/RESULT 위치·정지 유지와 확인 후 제거를 검사했다. [최종 JSON](v003-location-play-20261201/final/all-events-api.json). 빌드와 동시에 실행한 첫 검사에서는 12건 통과·18건 시간 초과/동시 작업 충돌이 발생했다. [실패 기록](v003-location-play-20261201/final/all-events-api-under-build-load.json)을 보존했다. 빌드와 브라우저를 종료한 뒤 새 격리 DB의 동일한 6명 동시 검사에서 30건 모두 통과했으며, 이를 운영 부하 시험 통과로 해석하지 않는다.

## 추가 위치 검수 중 발견한 회귀 — 진행 중

01~03번 실제 UI 이동에서 상황창이 열린 뒤에도 본인 NPC가 이동하는 것을 발견했다. NPC 회피의 전역 2.8m/s 제한이 로컬 4배속 서버 경로보다 느려 화면 위치가 지연되는 원인이다. 회피 계산의 속도 상한에 서버 경로 속도를 반영하고, 서버 정지 투영을 받으면 회피의 내부 위치도 같은 좌표에 맞추도록 수정했다. 서버 경로·시계·도착 판정은 변경하지 않았다.

Unity 이동 22개와 카메라·재질 14개, 합계 **36/36 통과**. 4배속 지속 이동과 뒤처진 NPC의 대화 정지 회귀 검사를 포함한다. [XML](v003-location-play-20261201/remaining/runtime/unity-tests.xml). 새 WebGL 빌드와 실제 화면 재검수는 진행 중이며, [수정 전 관측](v003-location-play-20261201/remaining/observations.json)은 최종 추가 위치 인수로 사용하지 않는다. 02번 신호등 렌즈의 빨간색 판독도 화면 검토 항목이다.

## 이전 실패 이력과 수정 근거

## 수정과 근거

- 카페 08번 접근 중 불투명 지붕이 카메라를 가렸다. v003 파생 빌드에만 카메라 각도 상승을 켰으며, Renderer가 없는 `QP_COL_S04` 충돌 프록시와 얇은 지붕도 감지한다. 건물 재질은 변경하지 않는다. 중간 후보의 실제 화면에서 접근 시 시야 확보, 입장 시 의도된 숨김, 확인 후 거리 귀환을 확인했다([입구](v003-location-play-20261201/8-entrance-detail.png), [귀환](v003-location-play-20261201/8-return-detail.png)). 이 후보에는 아래 재질 수정이 아직 없었다.
- 아이 05번의 수평 자세를 발견해 Animator 바깥 부모에서 Humanoid 축을 보정하고, 실제 스킨 메시를 베이크한 경계로 크기와 접지 위치를 계산했다. 운반자에도 같은 처리를 적용하며 Generic 고양이 축은 유지한다.
- 중간 후보에서 역할 NPC가 분홍색으로 표시됐다([아이 수정 전](v003-location-play-20261201/5-materials-before.png)). 격리 프로젝트 준비 시 FBX `.meta`의 외부 재질 GUID까지 수집하도록 수정했다. 재질을 복원한 뒤 FBX를 강제 재가져와 이전 null 슬롯 캐시도 갱신한다. 의존 파일은 562개에서 595개로 늘었다.

## 완료한 검사

| 검사 | 결과와 근거 |
|---|---|
| Unity EditMode | **14/14 통과**. 벽·얇은 지붕·실제 카페 충돌, 재질 유지, 아이/운반자 애니메이션 중 뼈와 베이크 메시 직립, 세 역할 재질 참조, 씬 저장·재로딩 후 컨트롤러 유지. [XML](v003-location-play-20261201/unity-tests.xml) |
| 웹 경로·브리지 회귀 | **20/20 통과**. `v003-build-readiness`, `unity-bridge`, `participant-npc-motion`, `npc-place-trajectory` |
| 실제 API/DB | **PASS**. 서버 권위 도착, ACTIVE/RESULT 정지, 응답 재전송 멱등성, 원장 한 건, 도시 반영값, 확인 후 귀환. 도착 관측 9.999초. [JSON](v003-location-play-20261201/api.json) |
| 원본 씬 | SHA-256 `2c0d5223f2c66f1c788be0f04662305fcbc101e009c27c1b22db9e9b5aa9101e` 유지 |

## 빌드 실패와 복구

WASM 링크 후 추가 빌드 단계에서 저장 공간이 소진되어 C++ 출력 쓰기가 실패했다. 공간 확보를 위해 컴파일된 임시 C++를 먼저 정리한 조치는 추가 단계의 재생성을 유발했고 빌드 시간을 늘렸다. 이후 실패 로그를 보존하고, 교체 중 비워 둔 후보의 data/wasm을 포함한 7개 파일을 정상 기본 빌드로 복원했다. [실패 로그](v003-location-play-20261201/build-failed.log), [복원 파일 해시](v003-location-play-20261201/restored-runtime.json), [기계 판독 상태](v003-location-play-20261201/status.json).

후속 실행에서 충분한 디스크 여유를 확인하고 격리 프로젝트의 캐시를 새로 생성하여 이 실패를 복구했다. 최종 반영 여부와 화면 근거는 문서 상단을 따른다.

이전 `v003-location-play-20261130/observations.json`에는 브라우저 REPL의 오래된 변수 캡처로 상황 번호와 일부 시각이 잘못 기록됐다. 이를 개별 경로 통과나 소요 시간 근거로 사용하지 않는다. 이번 폴더의 `observations.json`은 카페 08번 관측만 기록한다. 11월 30일의 API 30상황 및 다음 문항 UI 30상황 통과는 [별도 기능 검증](v003-all-events-20261130.md)이며, 개별 위치의 최종 렌더링 통과를 의미하지 않는다. 실물 휴대폰 성능과 전시 승인은 미확인이다.
