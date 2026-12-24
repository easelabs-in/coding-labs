import { CircleAlert, CirclePause, Clock, RotateCcw } from "lucide-react";
import { Button } from "@ui-sdk/react/button";
import "./grading-status.css";

export function GradingStatus({
  state,
  review,
  faculty,
  busy,
  retry,
}: {
  state: string;
  review: "service" | "unsupported" | null;
  faculty: boolean;
  busy: boolean;
  retry: () => void;
}) {
  // Students get a short helper line. Faculty get the actual reason.
  const status =
    state === "queued"
      ? {
          Icon: Clock,
          title: "In line",
          student: "Grading soon.",
          reason: "Waiting to be graded.",
        }
      : state === "paused"
        ? {
            Icon: CirclePause,
            title: "On hold",
            student: "Your work is safe. Grading picks up later.",
            reason: "Monthly grading limit reached.",
          }
        : state === "unsupported"
          ? {
              Icon: CircleAlert,
              title: "Needs a look",
              student: "Not graded yet. This is on us, not you.",
              reason:
                review === "service"
                  ? "Grading failed after 3 retries."
                  : "No simulated result for this program.",
            }
          : null;
  if (!status) return null;
  const { Icon, title, student, reason } = status;
  return (
    <>
      <p className={`grading-status ${state}`} role="status">
        <Icon aria-hidden="true" />
        <span>
          <strong>{title}.</strong> {faculty ? reason : student}
        </span>
      </p>
      {faculty && state === "unsupported" && (
        <Button disabled={busy} onClick={retry}>
          <RotateCcw aria-hidden="true" />
          Try again
        </Button>
      )}
    </>
  );
}
