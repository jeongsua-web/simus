// Uses the same presence window for the public count and the administrator roster.
export const onlineParticipant = `ps.profile_completed_at IS NOT NULL
  AND p.last_seen_at > statement_timestamp()-interval '45 seconds'
  AND EXISTS (SELECT 1 FROM simus.participant_credentials c
    WHERE c.participant_id=p.id AND c.revoked_at IS NULL
      AND (c.expires_at IS NULL OR c.expires_at > statement_timestamp()))`;
