-- Called only by the disposable --demo launcher, after the standard v003 DRAFT setup.
BEGIN;
DO $$
DECLARE
  target constant uuid := '16000000-0000-0000-0000-000000000001';
  plaza uuid;
BEGIN
  IF current_database() <> 'simus_v003_local' THEN
    RAISE EXCEPTION 'Disposable v003 local database required';
  END IF;
  PERFORM 1 FROM simus.simulation_sessions
    WHERE id = target AND status = 'DRAFT'
    AND npc_motion->>'map_version' = 'city-masterplan-v003-local-v1'
    AND npc_motion->>'path_version' = 'city-masterplan-v003-plaza30-v1'
    FOR UPDATE;
  IF NOT FOUND OR EXISTS (SELECT 1 FROM simus.participant_sessions) THEN
    RAISE EXCEPTION 'Unjoined v003 DRAFT required';
  END IF;

  SELECT id INTO STRICT plaza FROM simus.session_situations
    WHERE session_id = target AND code = 'EXHIBITION_30' AND event_location IS NOT NULL;
  DELETE FROM simus.choice_region_effects WHERE session_id = target AND situation_id <> plaza;
  DELETE FROM simus.session_choices WHERE session_id = target AND situation_id <> plaza;
  DELETE FROM simus.session_situations WHERE session_id = target AND id <> plaza;
  UPDATE simus.simulation_sessions SET name = 'SIM:US 기말발표 로컬 시연' WHERE id = target;
END
$$;
COMMIT;
