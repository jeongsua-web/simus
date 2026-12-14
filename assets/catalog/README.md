# 에셋 찾기

2026-11-24부터 웹 회차는 CityMasterplan_v003을 사용한다. v001·v002 WebGL 배포본과 독립 미리보기는 [배포본 보관소](../archive/maps/retired-webgl/README.md)로 옮겼다. [파일 이동 및 SHA-256 기록](moves-2026-11-24.json).

## CityMasterplan_v003 광장 에셋 분리

광장 바닥과 축제 부스 3종을 독립 Blender 원본과 Unity용 FBX로 분리했다. [에셋 위치, 내보내기 및 검증 방법](../library/maps/city_masterplan_v003_modular/README.md)을 참고한다.

## CityRebuild_v002 Phase 8-A/B 폴리싱

카메라·도시 시각 개선은 기존 v002 배치를 유지하는 작업이다. 신규 [가로 소품 kit](../library/props/city_v002_phase8_street_kit_v001/README.md)은 별도 Blender 원본과 FBX로 제작한 화단·벤치·가로등이며 `received`다. 씬 전용 재질·장식 메시의 위치는 `unity/Assets/SIMUS/Scenes/city_rebuild_v002/phase8/`다. 기존 Blender 원본과 기존 재질 자산을 덮어쓰지 않는다. [실제 Game 카메라 전후 비교](../../docs/verification/city-rebuild-v002-phase8-captures/index.html)의 최종 검증 여부는 [Phase 8 QA](../../docs/verification/city-rebuild-v002-phase8-qa.md)를 기준으로 확인한다. 조명·성능 최적화(8-C/D) 및 전시 승인과는 별개다.

## CityRebuild_v002 Phase 4–7 후속 구현

[작업 씬](../../unity/Assets/SIMUS/Scenes/city_rebuild_v002/CityRebuild_v002.unity)에 공원·하천과 보행 그래프가 추가되었다. 기존 공원 FBX 2개, STREET_TREE와 REUSED_BENCH를 재사용하며, 나무 축 보정과 벤치 배치는 원본 모델을 바꾸지 않고 씬에서 수정한다. 아래 Phase 1–3 기록은 당시 인계 상태다. 현재 실행 결과와 미검증 범위는 [Phase 7 QA](../../docs/verification/city-rebuild-v002-phase7-qa.md)를 확인한다. 에셋 승인 상태와 전시 map_version은 이 작업으로 변경하지 않는다.

## 2026-10-15 CityRebuild_v002 하천

Phase 4 공원 범위에 [하천 설계](../../docs/planning/city_rebuild_v002/river-design.md)를 추가했다. 동쪽 공원 안의 10m 수면, 절개 하상·둔치, 양안 산책로는 Unity 씬 전용 생성 메시다. 신규 제작 모델은 [보행교 kit v001](../library/props/river_footbridge_v001/README.md) 한 묶음이며, 28.70m/32.10m deck와 별도 난간 모듈을 사용한다. Blender 원본/실제 FBX 재가져오기 검증이 포함되어 있고 상태는 `received`다. 실제 씬·NPC 검증 범위는 [하천 QA](../../docs/verification/city-rebuild-v002-river-qa.md)에서 확인한다. 기존 건물·도로·원본 맵 FBX의 대체본이나 전시 승인 에셋을 의미하지 않는다.

[정리 규칙](../ASSET_RULES.md) · [납품·승인 목록](../manifest.csv) · [전체 파일 목록](inventory.json) · [2026-10-08 이동 이력](moves-2026-10-08.json)

## 2026-10-14 승인된 v002 Unity 구현 — Phase 1~3

[CityRebuild_v002 작업 씬](../../unity/Assets/SIMUS/Scenes/city_rebuild_v002/CityRebuild_v002.unity)은 [승인된 v002 layout](../../docs/planning/city_rebuild_v002/layout.json)을 Unity에서 조립한 검토용 도시다. 캠퍼스 14동·외부 건물 55개와 운동장·농구장·테니스장은 기존 FBX 메시를 재사용하며, 도로·보도·교차로 메시와 재질은 작업 씬 폴더에 보관한다. 원본 Blender·FBX를 재내보내거나 자산 승인 상태를 변경하지 않았다. [구현 기록](../../docs/verification/city-rebuild-v002-unity.md) · [QA 및 미검증 항목](../../docs/verification/city-rebuild-v002-qa.md). Phase 4~7의 공원 장식·NPC 보행망 연결·카메라/성능 검증은 후속 범위다.

## 2026-10-13 도로·구역 리빌드 초안

[수정용 복제 씬](../../unity/Assets/SIMUS/Scenes/map_rebuild_draft/map_rebuild_draft.unity)과 [배치 원본](../../unity/Assets/SIMUS/Scenes/map_rebuild_draft/layout.json)은 Unity 기준의 임시 도로·학교·상가·주거·공원 배치다. [전용 생성기](../../unity/Assets/Editor/MapRebuildDraftSetup.cs)가 배치 원본을 읽는다. 기존 활성 씬과 전시 데이터의 대체본이나 승인된 맵이 아니다. [Blender 실측 조사](../../docs/verification/map-rebuild-blender-2026-10-13.md)와 [Unity 작업·검증 기록](../../docs/verification/map-rebuild-unity-2026-10-13.md)을 함께 확인한다.

## 제작 라이브러리

| 분류 | 제작 묶음 |
|---|---|
| 건물 | [부지](../library/buildings/building_plot/README.md), [편의점](../library/buildings/convenience_store/README.md), [백화점](../library/buildings/department_store/README.md) |
| 도로 | [직선](../library/roads/road_straight/README.md), [모퉁이](../library/roads/road_corner/README.md), [교차로](../library/roads/road_crossroad/README.md), [주차장](../library/roads/parking_lot/README.md) |
| 소품 | [한글 안내판](../library/props/korean_guide_signs/README.md), [도로 표지판](../library/props/road_signs/README.md), [가로등](../library/props/streetlight/README.md), [신호등](../library/props/traffic_light/README.md) |
| 식생·가로 시설 | [나무·화단·벤치·쓰레기통 묶음](../library/vegetation/street_landscape/README.md) |

위 자료는 접수 후보다. 서로 다른 백화점·아파트·캐릭터 버전을 이름만 보고 대체 관계로 확정하지 않는다. ZIP 11개는 `assets/archive/packages/`, Blender 자동 백업 3개는 `assets/archive/backups/`에 있다.

## Unity 에셋 목록

기존 납품 묶음을 해체해 용도별로 이동했다. 일부 Blender 원본은 외부 참조 보존을 위해 FBX 옆에 유지한다.

| 자료 | 현재 위치 | 의미 |
|---|---|---|
| 새 맵 제작 후보 | [대학 맵 v003](../../unity/Assets/SIMUS/Art/maps/university_v003) | 추적 테스트에 FBX 사용. 전시 map_version 미확정 |
| 개별 건물·소품·공원 | [건물](../../unity/Assets/SIMUS/Art/buildings), [소품](../../unity/Assets/SIMUS/Art/props), [식생](../../unity/Assets/SIMUS/Art/vegetation), [도로](../../unity/Assets/SIMUS/Art/roads) | 제작 묶음, 개별 채택 미확인 |
| 제작 미리보기·검증 | [맵 제작 보고서](../../assets/library/maps/university_v003/reports) | 제작 당시 자료 |
| 아파트 묶음 | [아파트 v001](../../unity/Assets/SIMUS/Art/buildings/apartment_complex_v001), [통합 아파트 v001](../../unity/Assets/SIMUS/Art/buildings/apartment_complex_unified_v001) | 두 버전 유지, 대체 여부 미확인 |
| 캐릭터 | [HairFix v001](../../unity/Assets/SIMUS/Art/characters/modular_hairfix_v001) | Happiness_Animations 사용, CapFix 원본 및 역할 NPC 유지. HairFix 구버전·옛 백업은 2026-10-09 정리 |
| 추적 테스트 장면 | [NPC 추적 테스트](../../unity/Assets/SIMUS/Scenes/npc_follow_test) | 현재 활성 빌드 장면. Happiness_Animations FBX / NEUTRAL_WALK 사용 |
| 백화점 v2 | [department_store_v2](../../unity/Assets/department_store_v2) | manifest에 received로 등록, 전시 채택 미정 |
| 이전 시제품 | Neighborhood 모델·장면은 2026-10-13 사용자 요청으로 삭제 | [삭제 기록](neighborhood-cleanup-2026-10-13.json), Git 이력에서 복원 가능 |

현재 사용 근거는 `unity/Assets/Editor/CompletedMapFollowSetup.cs`의 MapPath/CharacterPath 및 `unity/ProjectSettings/EditorBuildSettings.asset`다. Unity 실행 검증 결과는 아래 후속 기록에서 확인한다. 범용 캐릭터 파일이 있다고 API 9성향의 최종 캐릭터가 납품된 것으로 처리하지 않는다.

## 2026-10-08 정리 기록

- `assets/assets`의 143개 파일을 이동하고 이동 직후 SHA-256 일치를 확인했다. 숨김 Finder 메타데이터 1개도 보관했으며 일반 inventory에서는 제외한다.
- 12개 제작 묶음을 유형별로 나누고 원본·교환본·미리보기·보고서를 분리했다. 공급자 `사용안내.md` 원문은 보존하고 실제 새 경로를 담은 README를 추가했다.
- GLB 31개를 manifest에 received 후보로 등록했다. 승인 상태와 새 맵 좌표는 추정하지 않았다.
- 첫 정리에서는 Unity를 유지했으나, 아래 후속 정리에서 실제 이동했다.
- 기존 작업 중이던 문서 변경과 `simus-stage4-8` 삭제는 유지했다.
- 이동 이력의 해시는 이동 당시 증거다. 이후 정상적인 모델 수정에 대한 현재 해시는 inventory와 manifest를 사용한다.

## Unity 후속 정리

- [이동 기록](moves-2026-10-08-unity.json): 1,442개 파일을 이동 직후 해시 비교했다. 중첩 프로젝트 캐시와 메타데이터도 삭제하지 않고 보관했다.
- [경로 대응표](unity-path-mapping.json): 기존 묶음 → 새 분류 경로. 파일별 예외는 이동 기록이 정확한 기준이다.
- 이동 시 기존 `.meta` 내용을 보존했고 Unity 밖으로 옮기는 GUID에 대한 활성 직렬화 에셋의 참조가 없음을 검사했다.
- 테스트 장면/컨트롤러 GUID를 유지하고 편집기 코드, 빌드 설정, 운영 문서의 경로를 갱신했다.
- Unity 실행 검증: Unity 6000.3.24f1이 새 경로의 테스트 장면·맵 FBX·HairFix FBX를 인식하고 재가져왔다. 이후 대형 .blend 변환이 5분 이상 지연되어 이번 배치 프로세스를 종료했다. Play Mode 완료는 미확인이다. 모델의 재질 슬롯/자기 교차 폴리곤 경고가 출력됐다. 새 맵 전시 승인이나 상황 좌표 확정과는 별개다.

- [정적 검증 결과](unity-reorganization-verification.json): 장면·컨트롤러 외부 GUID 5개 모두 해석, 누락 0개.

## 2026-10-09 환경 상태 및 역할 NPC

[맵 업데이트](../library/maps/university_v003/Environment_States_v3.md) · [역할 NPC](../library/characters/role_variants_v001/README.md). 환경 상태 원본 교체 및 FBX 추가, 경찰·미화원·범죄자 추가. 기존 HairFix 및 기본 맵 FBX 연결 유지. Unity 재가져오기/Play Mode 미실행.

## CapFix 행복도 애니메이션

[결과 및 경로](../library/characters/modular_hairfix_v001/reports/happiness_animations/결과보고.md). 기존 캐릭터 models 폴더에 CapFix 원본과 행복도 수정본/FBX/검증된 Humanoid 메타 추가. 기존 HairFix 유지.

## 2026-10-09 캐릭터 구버전 삭제 및 실행 연결 교체

사용자 요청으로 이전 백업 모델 6개, HairFix 모델 2개 및 대응 메타, 옛 중첩 npc_follow_test 설정 폴더를 정리했습니다. [삭제 목록 및 해시](character-cleanup-2026-10-09.json), [재생 검사](character-follow-validation-2026-10-09.json). 현재 장면과 걷기 컨트롤러는 Happiness_Animations를 사용하며 CapFix 원본과 역할 NPC는 보존합니다. 기존 제작 보고서의 HairFix 경로는 제작 당시 기록입니다.

## 2026-10-13 실제 맵 도시 스탯 배치

[사용 방법](../library/maps/university_v003/City_State_Usage.md) · [보고서](../library/maps/university_v003/reports/city_state_v001/Delivery_Report.md). 실제 맵 FBX에 독립 상태 318개, 쓰레기 슬롯 80개와 FX Anchor 18개를 통합했습니다. 57개 개별 에셋, 625 조합 및 6 Play Mode 조합 검사 완료. 기존 지도 GUID/캐릭터 연결은 유지하며 상태는 received입니다. 이전 환경 전용 FBX는 외부 백업 후 통합본으로 대체했습니다. 기존 기록은 당시 상태입니다.

## 2026-10-14 독립 공용화장실

[공용화장실 v001](../library/props/public_toilet_v001/README.md). 원본·FBX·공용 재질 9종·교체형 픽토그램·배치용 프리팹. received이며 맵에는 배치하지 않았습니다.

## 2026-10-14 독립 시내버스·택시

[시내버스 v001](../library/props/city_bus_v001/README.md) · [택시 v001](../library/props/taxi_v001/README.md). Blender 원본, FBX, 재질·텍스처, 바퀴·문·등화 제어 프리팹 및 LOD0/1을 제작했습니다. received이며 기존 맵에는 배치하지 않았습니다.

## 2026-10-14 독립 재활용 분리수거장

[원본·사용 안내·검수](../library/props/recycle_station_v001/README.md). 기존 정상 통 5개를 재사용하고 지붕·가림막·조명·슬롯을 새로 제작했습니다. 구조물/완성형 FBX·프리팹 제공, 15개 상태 교체 검사. received이며 맵에는 배치하지 않았습니다.

## 2026-10-14 대기환경 시설 원본 접수

[대기오염측정시설](../library/props/air_quality_monitoring_station_v001/README.md) · [미세먼지 알리미 신호등](../library/props/fine_dust_indicator_light_v001/README.md). 받은 Blender 파일을 이름 변경하여 보존했습니다. received, Unity 내보내기 및 맵 배치 미실행.

## 2026-10-14 카페·식당 상가 파생 에셋

[카페](../library/buildings/commercial_cafe_v001/README.md) · [식당](../library/buildings/commercial_restaurant_v001/README.md). 서로 다른 기존 상가를 보존한 1층 외관 파생본입니다. Blender·FBX·재질·텍스처·Unity 프리팹·검수 이미지 제공. received, 기존 맵 미배치.

## 2026-10-15 울고 있는 아이 NPC

[crying_child_v001](../library/characters/crying_child_v001/README.md). 아이 체형, Humanoid, 울음4클립, 독립 프리팹, GIF·이미지 검수 제공. received, 기존 맵 미배치.

## 2026-10-15 무거운 짐 운반 시민

[heavy_carrier_v001](../library/characters/heavy_carrier_v001/README.md) · [heavy_box_v001](../library/props/heavy_box_v001/README.md). 성인 Humanoid, 운반4클립, 독립 상자 및 프리팹. received, 기존 맵 미배치.


## 가상 지하철 출입구 신규 접수 (2026-10-15)

- [subway_entrance_v001](../library/buildings/subway_entrance_v001/README.md): 유리 캐노피, 계단20단, 에스컬레이터2대, 짧은 지하 통로. received, 기존 맵 미배치.
- Blender 원본·Unity FBX/프리팹·재질·표지 텍스처2장·검수 이미지18장과 설치 보고서 포함.


## 차량용·보행자용 신호등 신규 접수 (2026-10-16)

- [차량용 4구 신호등](../library/props/traffic_signal_vehicle_v001/README.md)
- [보행자 신호등](../library/props/traffic_signal_pedestrian_v001/README.md)
- 각 전체·헤드 프리팹, 공유 재질7개, SignalDisplay 상태 제어. 기본 빨간불, LOD0, 기존 맵 미배치. Unity 재생 모드에서 독립 제어와 깜빡임 검수. received.


## 2026-10-16 도로 통제 소품·정체불명의 상자

- [바리케이드·고깔콘·연결봉 세트](../library/props/road_control_v001/README.md): 독립모델8개, 프리팹8개, 경고등 별도.
- [정체불명의 운송 상자](../library/props/mystery_crate_v001/README.md): 경첩85도, 닫힘/열림 프리팹2개, 선택적 내부 발광.
- Blender 원본2개, Unity FBX9개, 개별 BoxCollider·공유재질·검수 이미지 및 보고서. received, LOD0, 기존 맵 미배치.


## 2026-10-16 대학 축제 모듈형 부스

- [기본형·음식·게임·안내 부스](../library/props/festival_booth_v001/README.md): 공통 천막 구조, 기존 현수막·깃발·장식 조명 재사용.
- Blender 원본1개, Unity FBX4개와 프리팹4개, 공유 재질·현수막 텍스처·검수 이미지. received, LOD0, 기존 맵 미배치.


## 2026-10-16 한국형 야외 유료 주차장

- [14면 주차장과 모듈](../library/roads/outdoor_parking_v001/README.md): 30×24m, 일반12·장애인1·EV1, 입출구 차단기·정산기·보행로·기존 가로등.
- Blender 원본1개, Unity FBX12개와 프리팹12개, 재질·아스팔트 텍스처·검수 이미지. received, LOD0, 기존 맵 미배치.


## 2026-10-19 턱시도 고양이 NPC

- [tuxedo_cat_v001](../library/characters/tuxedo_cat_v001/README.md): 독립 Blender 원본, Generic 사족보행 리그, 대기·걷기·앉기·앉은 대기·일어서기 5개 동작.
- Unity FBX·프리팹·컨트롤러·텍스처·검수 이미지/GIF 제공. received, LOD0, 기존 맵 미배치.
