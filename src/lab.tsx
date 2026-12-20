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
  const key = JSON.stringify([
    "draft",
    lab.user,
    lab.batch,
    lab.id,
    lab.deadline,
  ]);
  const [source, setSource] = useState(
    () => localStorage.getItem(key) ?? problem.starter,
  );
  const [saved, setSaved] = useState(() => localStorage.getItem(key) !== null);
  return (
    <>
      <label>
        Python
        <textarea
          spellCheck={false}
          value={source}
          maxLength={32000}
          onChange={(e) => {
            setSource(e.target.value);
            try {
              localStorage.setItem(key, e.target.value);
              setSaved(true);
            } catch {
              setSaved(false);
            }
          }}
        />
      </label>
      <small>{saved ? "Saved locally only" : "Draft has not been saved"}</small>
      <Practice code={source} sample={problem.tests[0].input!} />
      <p>
        Demo grading supports the starter and the version without{" "}
        <code>.lower()</code>. Other programs may stay ungraded.
      </p>
      <Button
        className="primary"
        disabled={busy || !source.trim() || Date.now() >= lab.deadline!}
        onClick={() => {
          if (window.confirm("Submit this code? You can only submit once."))
            send({ action: "submit", source });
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
  const [board, showBoard] = useState(true);
  return (
    <Assignment
      key={id}
      id={id}
      select={select}
      board={board}
      showBoard={showBoard}
    />
  );
}
function Assignment({
  id,
  select,
  board,
  showBoard,
}: {
  id: string;
  select: (id: string) => void;
  board: boolean;
  showBoard: (open: boolean) => void;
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
  if (query.error) return <p role="alert">{query.error.message}</p>;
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
              aria-current={!board && item.id === id ? "true" : undefined}
              onClick={() => {
                select(item.id);
                showBoard(false);
              }}
            >
              <span>{item.title}</span>
              <AssignmentStatus state={item.state} deadline={item.deadline} />
            </Button>
          ))}
        </nav>
      )}
    </aside>
  );
  const viewSwitch = faculty && (
    <div className="view-toolbar">
      <div className="segmented" role="group" aria-label="Assignment view">
        <Button
          aria-pressed={board}
          disabled={busy}
          onClick={() => showBoard(true)}
        >
          Board view
        </Button>
        <Button
          aria-pressed={!board}
          disabled={busy}
          onClick={() => showBoard(false)}
        >
          List view
        </Button>
      </div>
    </div>
  );
  if (faculty && board) {
    return (
      <article className="workspace faculty-workspace">
        {navigation}
        <div className="workspace-main">
          {viewSwitch}
          <h2>Assignment board</h2>
          {lab.assignments.length === 0 && (
            <p>
              No published assignments. Switch to List view to publish the first
              lab.
            </p>
          )}
          <div className="assignment-board">
            {boardGroups.map(([label, matches]) => {
              const items = lab.assignments.filter(matches);
              return (
                <div className="board-column" key={label}>
                  <h3>
                    {label} <small>{items.length}</small>
                  </h3>
                  <ul>
                    {items.map((item) => (
                      <li key={item.id}>
                        <Button
                          onClick={() => {
                            select(item.id);
                            showBoard(false);
                          }}
                        >
                          <span>{item.title}</span>
                          <AssignmentStatus
                            state={item.state}
                            deadline={item.deadline}
                          />
                        </Button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      </article>
    );
  }
  return (
    <article className={faculty ? "workspace faculty-workspace" : "workspace"}>
      {navigation}
      <div className="assignment-detail">
        {viewSwitch}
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
                    <p>Submission closed.</p>
                  ) : (
                    <Editor lab={lab} busy={busy} send={send} />
                  )
                ) : (
                  <>
                    <h3>Submission received</h3>
                    <small>
                      {new Date(submission.received).toLocaleString()}
                    </small>
                    <pre>{submission.source}</pre>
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

type AssignmentEntry = Lab["assignments"][number];
const boardGroups: [string, (item: AssignmentEntry) => boolean][] = [
  ["Open", (item) => !item.state && item.deadline > Date.now()],
  [
    "Needs grading",
    (item) =>
      item.state === "queued" ||
      item.state === "paused" ||
      item.state === "unsupported",
  ],
  ["Ready to release", (item) => item.state === "graded"],
  ["Released", (item) => item.state === "released"],
  [
    "Closed without submission",
    (item) => !item.state && item.deadline <= Date.now(),
  ],
];
