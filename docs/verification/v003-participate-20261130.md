# v003 참여 화면 결과 확인·이동 재개 검증

검증일: 2026-11-30. `node scripts/dev/v003-local.mjs`가 만든 새 임시 PostgreSQL 18과 `http://127.0.0.1:3210/participate`를 사용했다. 일반 개발/운영 DB는 사용하지 않았다. 데스크톱 Chrome에서 실제 WebGL을 로딩하고 CUA로 시민 등록·선택·확인 버튼을 조작했다.

## 결과

**로컬 참여 흐름 PASS.** `EXHIBITION_30` 출발 → 도착/정지 → 선택 → 실제 도시 변화량 → 결과 확인 → 귀환/이동 재개 → `EXHIBITION_01` 선택/결과 확인/재개를 확인했다. 전체 과정에서 Unity 캔버스를 클릭하지 않았다. 이전 11월 17일 빌드의 포커스 정지 문제는 이번 실제 배포 파일에서 재현되지 않았다.

| 검사 | 관측 결과 |
|---|---|
| 시민 등록·도시 로딩 | 시민증 등록 후 실제 도시·본인 NPC와 추적 카메라 표시 |
| 광장 출발 | 웹의 **상황 발생** 버튼만 클릭. 연속 화면 관측에서 NPC 보행과 카메라 이동 확인 |
| 광장 도착·정지 | 상자 옆에서 정지하고 원본 선택지 표시. 응답 전·후 NPC 위치 유지 |
| 첫 선택 결과 | `경찰에 신고한다.` 제출 후 응답 1회, 행복 0·치안 +3·청결 0 표시. 개인 성향 미표시 |
| 새로고침 복원 | RESULT에서 페이지 새로고침. 동일한 변화량·응답 1회·NPC 정지가 복원됨 |
| 결과 확인·귀환 | **확인하고 이동 재개** 클릭 후 결과 패널이 닫히고 NPC·카메라가 출발점 방향으로 이동 |
| 다음 문항 | **다음 상황** 클릭 시 `EXHIBITION_01` 표시. 응답한 30번은 상황 선택 목록에서 제외 |
| 후속 결과·재개 | `주워서 쓰레기통에 버린다.` 제출 후 응답 2회, 행복 +1·치안 0·청결 +3. 확인 후 NPC 이동, 1번도 선택 목록에서 제외 |

## 수정 사항

- 참여 훅과 타입에 RESULT를 연결하고 실제 적용된 도시 변화량 및 확인 API를 처리한다. 이 결과 대기는 격리 로컬 테스트 모드의 동작이다. 일반 회차는 기존대로 제출 후 이동을 재개한다.
- 도시 연결이 준비되기 전에는 상황 시작·결과 확인에 따른 이동 재개 버튼을 비활성화한다.
- 로컬 실행을 막던 `db/verify_schema.sql`의 테이블 수를 022 포함 26개로 갱신하고 `npc_event_start_requests` 존재도 확인한다. 관리형 init과 이 스키마 검사를 실제 임시 DB에서 통과했다. 원본 30상황·91선택지·점수·효과 보존 검사도 통과했다.
- 종료 신호 처리와 서버 종료의 `finally`가 정리 함수를 동시에 실행해 풀을 두 번 닫던 실행기 오류를 수정했다. 하나의 정리 Promise를 공유한다. 새 임시 DB로 다시 READY까지 시작한 뒤 Ctrl+C 종료 **exit 0**과 PostgreSQL PID 파일 제거를 확인했다.

## 자동 검사와 산출물

- `npx tsc --noEmit`, 변경된 참여 화면 3개 파일의 eslint, `npm run build` 통과.
- `node --test tests/v003-build-readiness.test.mjs tests/unity-bridge.test.mjs tests/participant-npc-motion.test.mjs tests/npc-place-trajectory.test.mjs`: **20 passed / 0 failed**. 기존 v002 테스트는 v003 렌더링 검증을 대신하지 않는다.
- `npm run unity:verify`: 기본 공개 경로 7개 파일 통과. 실제 브라우저가 사용한 `event-tests/`의 파일 해시도 기록했다. 그중 manifest·브리지·loader·framework·data·wasm 6개는 `web/v003-webgl.lock.json`과 크기·SHA-256이 같으며, HTML은 참조하는 빌드 파일명 접두사만 다르다. [빌드 근거](v003-participate-20261130/build.json).
- `node tests/v003-local-api.mjs <격리 실행기의 local-state.json>`: **PASS**. 실제 도착, ACTIVE/RESULT 정지, 선택 재전송 멱등성, 원장 1건, 실제 적용 변화량, 확인 재전송, 귀환, 후속 문항을 검사했다. [API 원자료](v003-participate-20261130/api.json). 서버 위치 관측과 위 실제 화면 관측은 별개다.
- `node --check scripts/dev/v003-local.mjs`, `git diff --check`, 에셋 catalog 생성·`--check` 통과. catalog는 두 실행 모두 6,706개 파일·동일내용 그룹 29개·오류 0개였으며 inventory 내용 변경은 없었다.

## 화면 근거

- [광장 도착·선택 전](v003-participate-20261130/01-active.png)
- [첫 선택 결과](v003-participate-20261130/02-result.png)
- [새로고침 후 결과 복원](v003-participate-20261130/03-result-restored.png)
- [확인 후 귀환 이동](v003-participate-20261130/04-resumed.png)
- [다음 상황](v003-participate-20261130/05-next-situation.png)
- [후속 선택 결과](v003-participate-20261130/06-follow-up-result.png)
- [2문항 완료 후 다음 상황 대기](v003-participate-20261130/07-ready-for-next.png)

## 검증 범위

현재 map/path는 `city-masterplan-v003-local-v1` / `city-masterplan-v003-plaza30-v1`이며 실제 씬 해시는 빌드 근거를 따른다. 이번에는 Unity 재빌드·맵 수정·위치 승인·운영 배포를 하지 않았다. 일반 회차, 나머지 28문항, 회차 마감 경계, 통신 단절·복구, 모바일 성능과 전시 인수는 이번 브라우저 통과 범위에 포함하지 않는다. `exhibition_ready=false`와 `EXHIBITION_30`만 승인된 위치 이벤트라는 기존 기준을 유지한다.
