import { Megaphone, Pencil, SkipForward, Undo2 } from "lucide-react";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";

export const releaseLabels = {
  immediate: "Right away",
  deadline: "After deadline",
  manual: "I'll do it",
};
export type ReleaseRule = keyof typeof releaseLabels;
export const statusLabel = {
  released: "Marks are out",
  soon: "Marks coming soon",
  ready: "Ready to share",
};

export type Submitted = {
  source: string;
  received: number;
  state: string;
  // Why grading needs a look.
  review: "service" | "unsupported" | null;
  // Sent to faculty only.
  doubleCheck?: boolean;
  restored?: boolean;
  canShare?: boolean;
  canChange?: boolean;
  result: null | {
    score: number;
    original: number;
    override: number | null;
    reason: string | null;
    verdicts: boolean[];
  };
};

export function ReleaseSelect() {
  return (
    <label>
      Share marks
      <select name="release" defaultValue="manual">
        {Object.entries(releaseLabels).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function SkipTest({
  skipped,
  faculty,
  disabled,
  skip,
  restore,
}: {
  skipped: boolean;
  faculty: boolean;
  disabled: boolean;
  skip: null | (() => void);
  restore: () => void;
}) {
  if (skipped)
    return (
      <>
        <span className="skipped">
          <strong>Skipped</strong>
          {!faculty && " This test had a problem, so it doesn't count."}
        </span>
        {faculty && (
          <Button disabled={disabled} onClick={restore}>
            <Undo2 aria-hidden="true" />
            Count this test
          </Button>
        )}
      </>
    );
  if (!faculty || !skip) return null;
  return (
    <Button
      disabled={disabled}
      onClick={() => {
        if (
          window.confirm(
            "Skip this test for everyone? Its marks stop counting. You can count it again later.",
          )
        )
          skip();
      }}
    >
      <SkipForward aria-hidden="true" />
      Skip this test
    </Button>
  );
}

export function Result({
  submission,
  problem,
  faculty,
  release,
  busy,
  send,
}: {
  submission: Submitted;
  problem: {
    maximum: number;
    published: number;
    tests: { skipped: boolean }[];
  };
  faculty: boolean;
  release: ReleaseRule;
  busy: boolean;
  send: (body: Record<string, unknown>) => void;
}) {
  const { result, state, doubleCheck, restored } = submission;
  if (!result)
    return state === "graded" && !faculty ? <p>{statusLabel.soon}</p> : null;
  const { score, original, override, reason } = result;
  const { maximum, published } = problem;
  const skipped = problem.tests.some((test) => test.skipped);
  const capped = override !== null && override > maximum;
  return (
    <>
      <h3>
        {maximum
          ? `${score}/${maximum} · ${Math.round((score * 10000) / maximum) / 100}%`
          : "No marks to count"}
      </h3>
      {(skipped || override !== null) && (
        <p>
          Original score {original}/{published}.
          {override !== null && (
            <>
              {" "}
              {skipped &&
                `Faculty set ${override}${capped ? `, capped at ${maximum}` : ""}. `}
              {reason}
            </>
          )}
        </p>
      )}
      {doubleCheck && (
        <p className="review">
          <strong>Double-check.</strong>{" "}
          {capped
            ? `Your score of ${override} is now capped at ${maximum} because a test was skipped.`
            : restored
              ? "A test counts again after you changed this score."
              : "A test was skipped after you changed this score."}
        </p>
      )}
      {faculty && (
        <>
          {state === "released" ? (
            <p>{statusLabel.released}</p>
          ) : (
            <p>
              {release === "deadline"
                ? "Marks go out after the deadline."
                : statusLabel.ready}
            </p>
          )}
          {submission.canChange && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                send({
                  action: "override",
                  score: Number(data.get("score")),
                  reason: data.get("reason"),
                });
              }}
            >
              <label>
                New score
                <Input
                  key={maximum}
                  name="score"
                  type="number"
                  defaultValue={capped ? String(maximum) : undefined}
                  min="0"
                  max={maximum}
                  required
                />
              </label>
              <label>
                Explanation for student
                <Input name="reason" required maxLength={1000} />
              </label>
              <Button type="submit" disabled={busy}>
                <Pencil aria-hidden="true" />
                Change score
              </Button>
            </form>
          )}
          {submission.canShare && (
            <Button
              className="primary"
              disabled={busy}
              onClick={() => send({ action: "release" })}
            >
              <Megaphone aria-hidden="true" />
              Share marks now
            </Button>
          )}
        </>
      )}
    </>
  );
}
