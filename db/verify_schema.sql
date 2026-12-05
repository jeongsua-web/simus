-- 관리형 init/upgrade (023 포함) 실행 후 핵심 제약조건을 검증한다.
-- 테스트 데이터는 마지막에 ROLLBACK하므로 DB에 남지 않는다.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL search_path = simus, public;

INSERT INTO admin_users (id, auth_subject, display_name)
VALUES ('00000000-0000-0000-0000-000000000001', 'verify-admin', '검증 관리자');

INSERT INTO simulation_sessions (
  id, name, scheduled_end_at, admission_buffer,
  expected_participants, expected_answers_per_person, impact_scale,
  rules_snapshot, created_by_admin_id
) VALUES
  ('00000000-0000-0000-0000-000000000011', '기본 버퍼 회차', now() + interval '1 hour', interval '5 seconds',
   10, 3, 1, '{}', '00000000-0000-0000-0000-000000000001'),
  ('00000000-0000-0000-0000-000000000012', '변경 버퍼 회차', now() + interval '1 hour', interval '12 seconds',
   10, 3, 1, '{}', '00000000-0000-0000-0000-000000000001');

DO $$
DECLARE actual_count integer;
BEGIN
  SELECT count(*) INTO actual_count
  FROM information_schema.tables
  WHERE table_schema='simus' AND table_type='BASE TABLE';
  IF actual_count <> 27 THEN
    RAISE EXCEPTION 'Expected 27 tables, found %', actual_count;
  END IF;

  IF to_regclass('simus.admin_city_adjustments') IS NULL THEN
    RAISE EXCEPTION 'Admin city adjustment ledger is missing';
  END IF;

  IF to_regclass('simus.npc_event_start_requests') IS NULL THEN
    RAISE EXCEPTION 'Manual NPC event request table is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM session_timing
    WHERE session_id='00000000-0000-0000-0000-000000000011'
      AND scheduled_end_at - auto_cutoff_at = interval '5 seconds'
  ) THEN
    RAISE EXCEPTION 'Default admission buffer was not applied';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM session_timing
    WHERE session_id='00000000-0000-0000-0000-000000000012'
      AND scheduled_end_at - auto_cutoff_at = interval '12 seconds'
  ) THEN
    RAISE EXCEPTION 'Per-session admission buffer was not applied';
  END IF;
END $$;

INSERT INTO session_situations (session_id,id,code,title,body)
VALUES (
  '00000000-0000-0000-0000-000000000011',
  '00000000-0000-0000-0000-000000000021',
  'VERIFY', '검증 상황', '복합 FK 검증'
);

DO $$
BEGIN
  BEGIN
    INSERT INTO session_choices (session_id,situation_id,label)
    VALUES (
      '00000000-0000-0000-0000-000000000012',
      '00000000-0000-0000-0000-000000000021',
      '잘못된 회차의 선택지'
    );
    RAISE EXCEPTION 'Cross-session choice unexpectedly succeeded';
  EXCEPTION WHEN foreign_key_violation OR restrict_violation THEN
    NULL;
  END;
END $$;

INSERT INTO participants (id)
VALUES ('00000000-0000-0000-0000-000000000031');

DO $$
BEGIN
  BEGIN
    INSERT INTO participant_credentials (
      participant_id,token_hash,created_at,revoked_at
    ) VALUES (
      '00000000-0000-0000-0000-000000000031',
      'invalid-time', now(), now() - interval '1 second'
    );
    RAISE EXCEPTION 'Invalid revoked_at unexpectedly succeeded';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
END $$;

INSERT INTO participant_credentials (participant_id,token_hash)
VALUES ('00000000-0000-0000-0000-000000000031','valid-token-hash');

DO $$
BEGIN
  BEGIN
    DELETE FROM participants
    WHERE id='00000000-0000-0000-0000-000000000031';
    RAISE EXCEPTION 'Referenced participant unexpectedly deleted';
  EXCEPTION WHEN foreign_key_violation OR restrict_violation THEN
    NULL;
  END;
END $$;

DO $$
DECLARE before_update timestamptz; after_update timestamptz;
BEGIN
  SELECT updated_at INTO before_update FROM simulation_sessions
  WHERE id='00000000-0000-0000-0000-000000000011';
  PERFORM pg_sleep(0.01);
  UPDATE simulation_sessions SET name='갱신 확인 회차'
  WHERE id='00000000-0000-0000-0000-000000000011';
  SELECT updated_at INTO after_update FROM simulation_sessions
  WHERE id='00000000-0000-0000-0000-000000000011';
  IF after_update <= before_update THEN
    RAISE EXCEPTION 'updated_at trigger did not advance the timestamp';
  END IF;
END $$;

-- Synthetic coordinates below are test fixtures only, never session/region seeds.
DO $$
DECLARE valid jsonb := '{"map_version":"unit-test","path_version":"unit-test","points":[[0,0,0],[1,0,0]],"speed_mps":1,"loop":true}';
BEGIN
  IF NOT simus.valid_npc_motion(valid)
    OR simus.valid_npc_motion(valid - 'loop')
    OR simus.valid_npc_motion(jsonb_set(valid, '{points}', '[[0,0,0],[0,0,0]]'))
    OR simus.valid_npc_motion(jsonb_set(valid, '{points}', '[[0,0,0],[1,"bad",0]]')) THEN
    RAISE EXCEPTION 'NPC route validation failed';
  END IF;
  BEGIN
    INSERT INTO simus.participant_sessions (session_id, participant_id, npc_motion)
    VALUES ('00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000031', valid);
    RAISE EXCEPTION 'Unconfigured NPC membership unexpectedly succeeded';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  UPDATE simus.simulation_sessions SET npc_motion=valid
    WHERE id='00000000-0000-0000-0000-000000000011';
  INSERT INTO simus.participant_sessions (session_id, participant_id, npc_motion)
    VALUES ('00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000031', valid);
  BEGIN
    UPDATE simus.participant_sessions SET npc_motion=jsonb_set(valid, '{speed_mps}', '2')
      WHERE session_id='00000000-0000-0000-0000-000000000011';
    RAISE EXCEPTION 'NPC snapshot mutation unexpectedly succeeded';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;

DO $$
DECLARE event_id uuid;
BEGIN
  IF NOT simus.valid_event_location('{"map_version":"unit-test","point":[0,0,0],"radius_m":2}')
    OR simus.valid_event_location('{"map_version":"unit-test","point":[0,0,0],"radius_m":0}')
    OR simus.valid_event_point('[0,"bad",0]') THEN
    RAISE EXCEPTION 'Event location validation failed';
  END IF;
  INSERT INTO simus.npc_event_states(session_id,participant_id)
    VALUES ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000031');
  INSERT INTO simus.npc_events(session_id,participant_id,situation_id,trigger_kind)
    VALUES ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000031',
      '00000000-0000-0000-0000-000000000021','DEADLINE') RETURNING id INTO event_id;
  BEGIN
    INSERT INTO simus.npc_events(session_id,participant_id,situation_id,trigger_kind)
      VALUES ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000031',
        '00000000-0000-0000-0000-000000000021','LOCATION');
    RAISE EXCEPTION 'Concurrent active event unexpectedly succeeded';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  UPDATE simus.npc_events SET status='COMPLETED',completed_at=clock_timestamp() WHERE id=event_id;
  INSERT INTO simus.npc_events(session_id,participant_id,situation_id,trigger_kind)
    VALUES ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000031',
      '00000000-0000-0000-0000-000000000021','DEADLINE');
  BEGIN
    UPDATE simus.npc_event_states SET guidance_point='[0,0,0]'
      WHERE session_id='00000000-0000-0000-0000-000000000011';
    RAISE EXCEPTION 'Incomplete guidance unexpectedly succeeded';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;
ROLLBACK;
SELECT 'schema verification passed' AS result;
