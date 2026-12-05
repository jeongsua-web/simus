BEGIN;

CREATE TABLE simus.admin_city_adjustments (
  session_id uuid NOT NULL REFERENCES simus.simulation_sessions(id) ON DELETE RESTRICT,
  state_version bigint NOT NULL CHECK (state_version > 0),
  admin_id uuid NOT NULL REFERENCES simus.admin_users(id) ON DELETE RESTRICT,
  request_key uuid NOT NULL,
  changes jsonb NOT NULL CHECK (jsonb_typeof(changes) = 'object' AND changes <> '{}'::jsonb),
  applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (session_id,state_version),
  UNIQUE (admin_id,request_key)
);

CREATE TRIGGER immutable_rows BEFORE UPDATE OR DELETE ON simus.admin_city_adjustments
  FOR EACH ROW EXECUTE FUNCTION simus.reject_mutation();
CREATE TRIGGER immutable_truncate BEFORE TRUNCATE ON simus.admin_city_adjustments
  FOR EACH STATEMENT EXECUTE FUNCTION simus.reject_mutation();

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='simus_app') THEN
    GRANT SELECT, INSERT ON simus.admin_city_adjustments TO simus_app;
  END IF;
END $$;

COMMIT;
