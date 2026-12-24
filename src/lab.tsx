import {
  Send,
  RotateCcw,
  Megaphone,
  Save,
  CircleCheck,
  CirclePause,
  FileCheck,
  Lock,
  Pencil,
} from "lucide-react";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { Practice } from "./practice";
import { useDraft } from "./drafts";
import { DraftStatus } from "./draft-status";
import { DraftRecovery } from "./draft-recovery";

type Lab = {
  id: string;
  assignments: {
    id: string;
    title: string;
    deadline: number;
    state: string | null;
  }[];
  role: "student" | "faculty";
  user: string;
  batch: string;
  deadline: number | null;
  problem: null | {
    title: string;
    prompt: string;
    starter: string;
    maximum: number;
    tests: {
      input?: string;
      expected?: string;
      hidden: boolean;
      marks: number;
    }[];
  };
  submission: null | {
    source: string;
    received: number;
    state: string;
    result: null | {
      score: number;
      original: number;
      reason: string | null;
      verdicts: boolean[];
    };
  };
};
type Command = Record<string, unknown>;

function Editor({
  lab,
  send,
  busy,
}: {
  lab: Lab;
  send: (body: Command) => void;
  busy: boolean;
}) {
  const problem = lab.problem!;
  const draft = useDraft(lab, problem.starter);
  const source = draft.source;
  return (
    <>
      <label>
        Python
        <textarea
          spellCheck={false}
          value={source}
          maxLength={32000}
          readOnly={draft.held || draft.closed}
          onChange={(e) => draft.edit(e.target.value)}
        />
      </label>
      <DraftStatus draft={draft} />
      <DraftRecovery scope={lab} shown={source} />
      <Practice code={source} sample={problem.tests[0].input!} />
      <p>
        Demo grading supports the starter and the version without{" "}
        <code>.lower()</code>. Other programs may stay ungraded.
      </p>
      <Button
        className="primary"
        disabled={
          busy ||
          draft.held ||
          draft.closed ||
          !navigator.onLine ||
          !source.trim() ||
          Date.now() >= lab.deadline!
        }
        onClick={() => {
          if (window.confirm("Submit this code? You can only submit once."))
            send({ action: "submit", source, editor: draft.editor });
        }}
      >
        <Send aria-hidden="true" />
        Submit final answer
      </Button>
    </>
  );
}

export function Workspace() {
  const [id, select] = useState("reverse");
  return <Assignment key={id} id={id} select={select} />;
}
function Assignment({
  id,
  select,
}: {
  id: string;
  select: (id: string) => void;
}) {
  const endpoint = "/api/lab?id=" + encodeURIComponent(id);
  const query = useQuery<Lab>({
    queryKey: ["lab", id],
    queryFn: async () => {
      const res = await fetch(endpoint);
      if (!res.ok) throw Error("Reload to sign in again.");
      return res.json();
    },
    refetchInterval: (q) =>
      q.state.data?.role !== "faculty" &&
      q.state.data?.submission?.state === "released"
        ? false
        : 4000,
  });
  const mutation = useMutation({
    mutationFn: async (body: Command) => {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw Error(((await res.json()) as { error: string }).error);
    },
    onSettled: async () => {
      await query.refetch();
    },
  });
  if (query.error && !query.data)
    return <p role="alert">{query.error.message}</p>;
  if (!query.data) return <p>Loading lab…</p>;
  const lab = query.data;
  const { role, batch, problem, submission, deadline } = lab;
  const faculty = role === "faculty";
  const result = submission?.result;
  const busy = mutation.isPending;
  const send = mutation.mutate;
  const navigation = (
    <aside className="assignment-navigation">
      <small>
        Python / {batch} / {role}
      </small>
      {(faculty || lab.assignments.length > 0) && (
        <nav aria-label="Assignments">
          <h2>Assignments</h2>
          {faculty && lab.assignments.length === 0 && (
            <p>No published assignments</p>
          )}
          {lab.assignments.map((item) => (
            <Button
              key={item.id}
              disabled={busy}
              aria-current={item.id === id ? "true" : undefined}
              onClick={() => select(item.id)}
            >
              <span>{item.title}</span>
              <AssignmentStatus state={item.state} deadline={item.deadline} />
            </Button>
          ))}
        </nav>
      )}
    </aside>
  );
  return (
    <article className={faculty ? "workspace faculty-workspace" : "workspace"}>
      {navigation}
      <div className="assignment-detail">
        {!problem ? (
          <p>No assignment published yet.</p>
        ) : (
          <>
            <h2>{problem.title}</h2>
            <p>{problem.prompt}</p>
            {problem.tests.map((t, i) => (
              <div className="test" key={i}>
                <strong>
                  {t.hidden ? "Hidden test" : "Sample"} · {t.marks} marks
                </strong>
                {t.input !== undefined && (
                  <code>
                    {t.input} → {JSON.stringify(t.expected)}
                  </code>
                )}
                {result && (
                  <span>{result.verdicts[i] ? "Passed" : "Failed"}</span>
                )}
              </div>
            ))}
            {!deadline ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  send({
                    action: "publish",
                    deadline: new Date(
                      String(new FormData(event.currentTarget).get("deadline")),
                    ).getTime(),
                  });
                }}
              >
                <label>
                  Deadline
                  <Input type="datetime-local" name="deadline" required />
                </label>
                <Button className="primary" type="submit" disabled={busy}>
                  <Send aria-hidden="true" />
                  Publish to {batch}
                </Button>
              </form>
            ) : (
              <>
                <p>Due {new Date(deadline).toLocaleString()}</p>
                {!submission ? (
                  faculty ? (
                    <p>Waiting for a submission.</p>
                  ) : Date.now() >= deadline ? (
                    <>
                      <p>Submission closed.</p>
                      <DraftRecovery scope={lab} shown="" includeLocal />
                    </>
                  ) : (
                    <Editor lab={lab} busy={busy} send={send} />
                  )
                ) : (
                  <>
                    <h3>Submission received</h3>
                    <small>
                      {new Date(submission.received).toLocaleString()}
                    </small>
                    <p className="readonly-warning">
                      <Lock aria-hidden="true" />
                      <span>
                        <strong>Read-only.</strong> Submitted code cannot be
                        edited. You can still run it below.
                      </span>
                    </p>
                    <label>
                      Submitted code
                      <textarea
                        readOnly
                        spellCheck={false}
                        value={submission.source}
                        rows={Math.min(
                          18,
                          submission.source.split("\n").length + 1,
                        )}
                      />
                    </label>
                    <Practice
                      code={submission.source}
                      sample={problem.tests[0].input!}
                    />
                    {!faculty && (
                      <DraftRecovery
                        scope={lab}
                        shown={submission.source}
                        includeLocal
                      />
                    )}
                    {["queued", "paused"].includes(submission.state) && (
                      <>
                        <p>Grading paused. Your submission is safe.</p>
                        {faculty && (
                          <Button
                            disabled={busy}
                            onClick={() => send({ action: "retry" })}
                          >
                            <RotateCcw aria-hidden="true" />
                            Retry grading
                          </Button>
                        )}
                      </>
                    )}
                    {submission.state === "unsupported" && (
                      <p>No simulated result for this program. Ungraded.</p>
                    )}
                    {submission.state === "graded" && !faculty && (
                      <p>Waiting for faculty to release results.</p>
                    )}
                    {result && (
                      <>
                        <h3>
                          {result.score}/{problem.maximum} ·{" "}
                          {(result.score * 100) / problem.maximum}%
                        </h3>
                        {result.reason && (
                          <p>
                            Original score {result.original}/{problem.maximum}.{" "}
                            {result.reason}
                          </p>
                        )}
                        {faculty &&
                          (submission.state === "released" ? (
                            <p>Result released</p>
                          ) : (
                            <>
                              <form
                                onSubmit={(event) => {
                                  event.preventDefault();
                                  const data = new FormData(
                                    event.currentTarget,
                                  );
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
                                    name="score"
                                    type="number"
                                    min="0"
                                    max={problem.maximum}
                                    required
                                  />
                                </label>
                                <label>
                                  Explanation for student
                                  <Input
                                    name="reason"
                                    required
                                    maxLength={1000}
                                  />
                                </label>
                                <Button type="submit" disabled={busy}>
                                  <Save aria-hidden="true" />
                                  Save override
                                </Button>
                              </form>
                              <Button
                                className="primary"
                                disabled={busy}
                                onClick={() => send({ action: "release" })}
                              >
                                <Megaphone aria-hidden="true" />
                                Release result
                              </Button>
                            </>
                          ))}
                      </>
                    )}
                  </>
                )}
              </>
            )}
          </>
        )}
        {mutation.error && <p role="alert">{mutation.error.message}</p>}
      </div>
    </article>
  );
}

function AssignmentStatus({
  state,
  deadline,
}: {
  state: string | null;
  deadline: number;
}) {
  const [Icon, label] =
    state === "released"
      ? ([CircleCheck, "Result released"] as const)
      : state === "paused"
        ? ([CirclePause, "Grading paused"] as const)
        : state === "graded"
          ? ([FileCheck, "Ready to release"] as const)
          : state === "unsupported"
            ? ([CirclePause, "Needs review"] as const)
            : state
              ? ([FileCheck, "Submitted"] as const)
              : deadline <= Date.now()
                ? ([Lock, "Closed"] as const)
                : ([Pencil, "Open"] as const);
  return (
    <small>
      <Icon aria-hidden="true" />
      {label}
    </small>
  );
}
