# SIM:US 도시 마스터플랜 v003 기준 씬

2026-11-24 기준으로 아래 Unity 씬을 팀 통합 작업의 기준 씬으로 사용합니다.

- 기준 Unity 씬: `unity/Assets/SIMUS/Scenes/city_masterplan_v003/CityMasterplan_v003_EventPlaces.unity`
- 최신 도시 모델: `unity/Assets/SIMUS/Scenes/city_masterplan_v003/models/SIMUS_City_Masterplan_v003_QualityPass.fbx`
- 이벤트 장소 추가 모델: `unity/Assets/SIMUS/Scenes/city_masterplan_v003/event_places/SIMUS_Event_Places_v001.fbx`
- Blender 편집 원본: `assets/library/maps/city_masterplan_v003/source/SIMUS_City_Masterplan_v003_EventPlaces.blend`

`CityMasterplan_v003.unity`와 `CityMasterplan_v003_QualityPass.unity`는 제작 이력 보존용이며 신규 통합 작업의 기준 씬이 아닙니다.

## 기준 씬 구성 확인

- Build Settings에는 `CityMasterplan_v003_EventPlaces.unity` 한 개만 활성화되어 있습니다.
- 최신 QualityPass FBX의 GUID를 기준 씬이 직접 참조합니다. FBX 수정 시 동일 GUID로 자동 재가져오기되므로 모델을 다시 배치할 필요가 없습니다.
- 카메라는 8개를 보존하되 `CAM_Map_Overview` 한 개만 활성화되어 있고 MainCamera 태그를 사용합니다. 나머지 7개 검수 카메라는 비활성입니다.
- 주광 `LGT_WarmDay`와 실내 보조광 4개가 활성화되어 있습니다.
- `CITY_STATE_DENSITY`만 활성 상태 제어기로 사용하며 `QualityPass_ReadOnlyCityStateSource`를 직접 참조합니다. 미리보기 모드는 꺼져 있습니다.
- 이전 56슬롯용 `SIMUS_STATE_SLOTS_Controller`는 제작 이력과 기존 대상 보존을 위해 남겨 두되 컴포넌트가 비활성화되어 있어 중복 제어하지 않습니다.
- `QP_NavMesh`에는 `QualityWalkNavMesh_EntryFix` 데이터가 연결되어 있습니다.
- 이벤트 장소 30개와 상태 변화 바인딩 114개(HAP 6, SAF 14, CLN 74, POL 20)가 포함되어 있습니다.

## 검증 근거

- 이벤트 장소 보고서: `assets/library/maps/city_masterplan_v003/reports/event_places/`
- 도시 상태 밀도 보고서: `assets/library/maps/city_masterplan_v003/reports/state_density/`
- 기존 보고서 기준 이벤트 경로 30개, 오류 셰이더 0개, 상태 바인딩 누락 0개를 확인했습니다.
- 2026-11-24에는 씬 직렬화 구조와 Build Settings를 다시 확인했습니다. Unity 자동 검사는 로컬 라이선스 서비스가 백그라운드 실행을 허용하지 않아 새 Play Mode 검사를 추가하지 않았습니다.

## 남은 작업

- 팀원이 담당하는 NPC 이동·도착 판정과 기준 씬 연결
- 이벤트 발생·선택·결과 처리 런타임 연결
- 실제 `/api/city-state` 데이터로 네 도시 스탯 동시 적용 검사
- Windows/WebGL 목표 기기 성능 및 로딩 시간 측정
- 전체 맵 재질·창문·LOD·충돌의 화면 검수
- 서버 회차에 사용할 `map_version` 최종 확정

이 문서는 기준 씬을 확정하는 기록이며 전시 최종 승인이나 목표 기기 성능 승인을 뜻하지 않습니다.
