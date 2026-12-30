import { useEffect, useState } from "react";
import type { EventState } from "../types";

export function useParkMusicReaction(state: EventState | null, parkMusicAvailable: boolean) {
  const [playedEvent, setPlayedEvent] = useState<string>();
  const eventId = state?.phase === "RESULT" && state.outcome?.music_response ? state.event?.id : undefined;
  useEffect(() => {
    if (!eventId || !parkMusicAvailable) return;
    // Keep the camera at the encounter while the characters finish their response.
    const timer = window.setTimeout(() => setPlayedEvent(eventId), 3800);
    return () => window.clearTimeout(timer);
  }, [eventId, parkMusicAvailable]);
  return Boolean(parkMusicAvailable && eventId && eventId !== playedEvent);
}
