import { useEffect, useState } from "react";
import type { EventState } from "../types";

export function useChoiceReaction(state: EventState | null, available: boolean) {
  const [finishedEvent, setFinishedEvent] = useState<string>();
  const [timedOutEvent, setTimedOutEvent] = useState<string>();
  const eventId = state?.phase === "RESULT" && state.outcome?.reaction ? state.event?.id : undefined;
  const playing = Boolean(available && eventId && eventId !== finishedEvent && eventId !== timedOutEvent);
  useEffect(() => {
    if (!playing || !eventId) return;
    // Release confirmation if the frame is suspended or the snapshot never arrives.
    const timer = window.setTimeout(() => setTimedOutEvent(eventId), 8000);
    return () => window.clearTimeout(timer);
  }, [playing, eventId]);
  return { playing, onFinished: setFinishedEvent };
}
