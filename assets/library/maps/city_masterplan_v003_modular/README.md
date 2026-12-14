# CityMasterplan_v003 광장 에셋 분리

`CityMasterplan_v003_EventPlaces`의 광장 바닥과 축제 안내·음식·게임 부스를 각각 편집하고 내보낼 수 있도록 분리했다. 원본은 QualityPass 도시 FBX에서 가져왔다. 광장 주변과 도시의 다른 구역은 기존 QualityPass에 연결되어 있다.

## Blender에서 수정 및 내보내기

| 모듈 | 파일 이름 |
|---|---|
| 광장 바닥 | `plaza_ground` |
| 축제 안내 부스 | `booth_info` |
| 축제 음식 부스 | `booth_food` |
| 축제 게임 부스 | `booth_game` |

이 폴더의 `source/<모듈>.blend`를 수정한다. 저장소 루트에서 아래 명령의 `--module` 값에 수정한 모듈을 지정하면 해당 FBX만 `unity/Assets/SIMUS/Art/maps/city_masterplan_v003_modular/`에 내보낸다.

```sh
blender --background --python-exit-code 1 --python scripts/assets/export_v003_plaza.py -- --module plaza_ground
```

씬의 기존 위치와 재질 연결을 사용할 수 있도록 메시 오브젝트 이름, 로컬 원점, 재질 슬롯 순서를 유지한다. 내보내기 스크립트는 FBX 재가져오기 결과를 `reports/`에 기록한다. 새 원본·교환본의 SHA-256을 `assets/manifest.csv`에 반영한 뒤 `python3 scripts/assets/catalog.py`와 `python3 scripts/assets/catalog.py --check`를 차례로 실행한다. `--extract`는 기존 QualityPass에서 편집본을 처음 만들 때 사용하는 옵션이다.

## Unity에서 확인

부스를 추가로 배치할 때는 `unity/Assets/SIMUS/Prefabs/maps/city_masterplan_v003_modular/`의 안내·음식·게임 프리팹을 사용한다. 각 프리팹은 분리된 FBX와 기존 씬의 재질을 참조한다. 루트 스케일은 1이며 내부의 좌표 변환 계층이 원본 크기와 방향을 재현한다.

Unity `6000.3.24f1`에서 `SIMUS → City Masterplan v003 → Create modular plaza pilot`을 실행한다. 생성된 씬은 로컬 `Assets/SIMUS/Scenes/city_masterplan_v003/Builds/`에 저장된다. 생성기는 `EventPlaces` 씬의 오브젝트와 Transform, 재질을 유지하고 분리 대상의 메시 참조를 교체한다. 검증 씬은 v003 지도와 `EXHIBITION_30` 경로 계약을 사용한다.

`Verify modular plaza baseline parity`는 최초 분리본의 메시를 기존 도시와 비교한다. `Build modular plaza pilot WebGL`은 로컬 검증용 WebGL을 `unity/Builds/city_masterplan_v003_modular_plaza/`에 만든다. Unity 로그와 광장 경로 검사 보고서는 `unity/Logs/modular-plaza/`에서 확인한다.

기본 웹 배포는 `CityMasterplan_v003_EventPlaces`와 배포 잠금 파일을 사용한다. 광장 검증 씬은 로컬 작업용이며 에셋 상태는 `received`다.

## 검증 결과

- Blender 5.3.0에서 원본과 분리본을 각각 재가져왔다. 메시 197개의 이름·토폴로지·로컬 정점·법선·UV·색상·재질 슬롯이 일치했다.
- Unity 6000.3.24f1에서 메시 197개의 월드 바운드와 재질 슬롯별 삼각형을 비교하고, 씬 Transform 6,015개를 보존했다.
- `EXHIBITION_30`의 마커 10개 좌표, 경로 바닥 검사 58개 지점과 충돌 검사 결과가 [기존 경로 보고서](../../../../docs/verification/v003-local-physics.json)와 일치했다. 이 경로의 충돌면은 기존 `FULL_V003_WalkNetwork`다.
- Unity에 부스 프리팹 3종을 다시 배치하고 렌더러 196개의 위치·크기·재질과 개별 FBX 참조를 대조했다.
- Chrome에서 로컬 WebGL에 테스트용 NPC 상태를 전달해 이동·정지·상자 열기 완료·이동 재개를 확인했다. 데스크톱과 모바일 화면 크기에서 브리지와 브라우저 오류는 0건이었다. WebGL 데이터 파일은 기존 188,771,048바이트에서 188,770,957바이트로 91바이트 줄었다.

## Git 용량

QualityPass FBX의 LFS 객체는 129,803,468바이트다. 네 개의 모듈 FBX는 합계 1,239,376바이트이며 모듈당 17,644~418,876바이트다. Blender 원본 네 개의 합계는 935,973바이트다. `--module plaza_ground`를 실행한 뒤 나머지 모듈의 원본과 교환본 해시가 유지됐다. 이 단계의 전체 도시와 WebGL은 나머지 구역 때문에 QualityPass를 계속 참조한다.
