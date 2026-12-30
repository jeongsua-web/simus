import { notFound } from "next/navigation";
import ParticipationScreen from "../ParticipationScreen";
import { eventTestsEnabled } from "@/lib/routes/v003-event-routes";

export const dynamic = "force-dynamic";

export default function TestParticipationPage() {
  if (!eventTestsEnabled()) notFound();
  return <ParticipationScreen testControls />;
}
