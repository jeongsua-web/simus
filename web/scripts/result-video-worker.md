# 회차별 결과 도시 영상

Unity 프로젝트와 GPU가 있는 Windows PC에서 웹 서버와 별도로 `npm run result-video:worker`를 실행한다. Unity 6000.3.24f1 기본 설치 경로를 사용하며, 다른 경로는 `SIMUS_VIDEO_UNITY_EDITOR`로 지정한다. 렌더링에 쓰는 Unity 프로젝트는 편집기에서 닫아 둔다. 촬영 전용 체크아웃을 사용하려면 `SIMUS_VIDEO_UNITY_PROJECT`에 해당 Unity 프로젝트의 절대 경로를 지정한다.

웹과 작업기는 동일한 DB를 사용해야 한다. 두 프로세스에 동일한 절대 경로 `SIMUS_RESULT_VIDEO_DIR`를 지정하면 영상이 재시작 후에도 그 위치에 보존된다. 기본 경로는 실행 사용자 임시 폴더의 `simus-result-videos`다. 호스트가 서로 다르면 웹 서버가 작업기의 파일을 읽을 수 있는 공유 볼륨을 사용한다.

작업기는 확정된 v003 회차를 확인해 최종 버전의 MP4를 하나만 만든다. 임시 파일을 완성한 뒤 공개 이름으로 이동하며 실패 시 다음 시도를 기다린다. `npm run result-video:worker -- --once`로 대기 중인 회차를 한 번만 처리할 수 있다. 촬영 구간 이름과 좌표는 출력 폴더의 회차별 Unity 로그에 남는다.
