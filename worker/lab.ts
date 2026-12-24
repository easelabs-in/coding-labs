import { Effect } from "effect";
import {
  assignmentListSql,
  changeScore,
  countedMarks,
  isReleased,
  isReleaseRule,
  listedAssignment,
  resultSettingsSql,
  saveReleaseRule,
  skipTest,
  type AssignmentRow,
  type ReleaseRule,
} from "./results";

const template = {
  title: "Reverse a line",
  prompt:
    "Read one line. Print its characters in reverse order. Preserve case and spaces. End with a newline.",
  starter: "print(input()[::-1].lower())",
  tests: [
    { input: "abc", expected: "cba\n", marks: 3, hidden: false },
    { input: "Labs", expected: "sbaL\n", marks: 7, hidden: true },
  ],
};
type Lab = typeof template;
type Submission = {
  source: string;
  received: number;
  state: "queued" | "paused" | "unsupported" | "graded" | "released";
  score: number | null;
  override: number | null;
  reason: string | null;
  verdicts: string | null;
};

// Recorded stdout from the demo programs. Never execute submitted code in the Worker.
function simulate(source: string, lab: Lab) {
  const recordings = new Map([
    ["print(input()[::-1].lower())", ["cba\n", "sbal\n"]],
    ["print(input()[::-1])", ["cba\n", "sbaL\n"]],
    ["print(input()[::-1], end='')", ["cba", "sbaL"]],
    ["print(int(input()) ** 2)", ["16\n", "49\n"]],
    ["print(len(input().split()))", ["2\n", "3\n"]],
    ["print(input())", ["abc\n", "Labs\n"]],
  ]);
  const outputs = recordings.get(source.trim());
  if (!outputs) return null;
  const verdicts = lab.tests.map((test, i) => test.expected === outputs[i]);
  const score = lab.tests.reduce(
    (sum, t, i) => sum + (verdicts[i] ? t.marks : 0),
    0,
  );
  return { verdicts, score };
}

const error = (message: string, status = 400) =>
  Response.json({ error: message }, { status });
const conflict = () =>
  error("This lab has changed or closed. Reload to check its status.", 409);

export function labRequest(
  db: D1Database,
  user: string,
  request: Request,
  background: (task: Promise<unknown>) => void,
) {
  return Effect.gen(function* () {
    const first = <T>(sql: string, ...args: unknown[]) =>
      Effect.tryPromise(() =>
        db
          .prepare(sql)
          .bind(...args)
          .first<T>(),
      );
    const change = (sql: string, ...args: unknown[]) =>
      Effect.tryPromise(() =>
        db
          .prepare(sql)
          .bind(...args)
          .run(),
      ).pipe(Effect.map((r) => r.meta.changes === 1));
    const member = yield* first<{ batch: string; role: "faculty" | "student" }>(
      "SELECT batch, role FROM members WHERE user_id=?",
      user,
    );
    if (!member) return error("No batch access", 403);
    const { batch, role } = member;
    const faculty = role === "faculty";
    const id = new URL(request.url).searchParams.get("id") ?? "reverse";
    const row = yield* first<{ deadline: number; snapshot: string }>(
      "SELECT deadline,snapshot FROM labs WHERE batch=? AND lab_id=?",
      batch,
      id,
    );
    if (!row && id !== "reverse") return error("Assignment unavailable", 404);
    const lab: Lab = row ? JSON.parse(row.snapshot) : template;
    // The demo batch has one seeded student.
    const student = faculty
      ? (yield* first<{ user_id: string }>(
          "SELECT user_id FROM members WHERE batch=? AND role='student'",
          batch,
        ))?.user_id
      : user;
    if (!student) return error("No student enrolled", 404);
    const key = [batch, id, student];
    const submission = yield* first<Submission>(
      "SELECT source, received, state, score, override, reason, verdicts FROM submissions WHERE batch=? AND lab_id=? AND student=?",
      ...key,
    );
    const settings = (yield* first<{
      rule: ReleaseRule | null;
      skipped: string;
      review: number;
    }>(resultSettingsSql, batch, id, batch, id, ...key))!;
    const rule = settings.rule ?? "manual";
    const skipped = new Set<number>(JSON.parse(settings.skipped));
    const maximum = countedMarks(lab.tests, skipped);
    const released = Boolean(
      submission && row && isReleased(submission.state, rule, row.deadline),
    );
    if (request.method === "GET") {
      const list = yield* Effect.tryPromise(() =>
        db
          .prepare(assignmentListSql)
          .bind(student, student, batch)
          .all<AssignmentRow>(),
      );
      const visible = faculty || released;
      const verdicts: boolean[] | null =
        visible && submission?.verdicts
          ? JSON.parse(submission.verdicts)
          : null;
      return Response.json({
        id,
        assignments: list.results.map((a) => listedAssignment(a, faculty)),
        role,
        batch,
        user,
        deadline: row?.deadline ?? null,
        release: rule,
        problem:
          row || faculty
            ? {
                title: lab.title,
                prompt: lab.prompt,
                starter: lab.starter,
                maximum,
                published: countedMarks(lab.tests, new Set()),
                tests: lab.tests.map((t, i) => ({
                  ...(t.hidden && !faculty
                    ? { marks: t.marks, hidden: true }
                    : t),
                  skipped: skipped.has(i),
                })),
              }
            : null,
        submission: submission && {
          source: submission.source,
          received: submission.received,
          state: released ? "released" : submission.state,
          ...(faculty && {
            review: Boolean(settings.review),
            canShare: submission.state === "graded" && rule === "manual",
            canChange:
              submission.state === "graded" || Boolean(settings.review),
          }),
          result: verdicts && {
            original: submission.score!,
            score:
              submission.override === null
                ? countedMarks(lab.tests, skipped, verdicts)
                : Math.min(submission.override, maximum),
            override: submission.override,
            reason: submission.reason,
            verdicts,
          },
        },
      });
    }
    if (request.method !== "POST") return error("Invalid method", 405);
    if (
      request.headers.get("Origin") !== new URL(request.url).origin ||
      !request.headers.get("Content-Type")?.startsWith("application/json")
    )
      return error("Invalid origin or format", 403);
    const body = yield* Effect.promise(() =>
      request.json<Record<string, unknown>>().catch(() => null),
    );
    if (!body) return error("Invalid request");
    const { action, deadline, source, score, reason, release, test } = body;
    if (faculty && action === "publish") {
      if (
        !Number.isSafeInteger(deadline) ||
        typeof deadline !== "number" ||
        deadline <= Date.now() ||
        deadline > 8640000000000000
      )
        return error("Choose a future deadline.");
      const chosen = release ?? "manual";
      if (!isReleaseRule(chosen)) return error("Choose when to share marks.");
      if (row) return conflict();
      const [published] = yield* Effect.tryPromise(() =>
        db.batch([
          db
            .prepare("INSERT OR IGNORE INTO labs VALUES (?,?,?,?)")
            .bind(batch, id, deadline, JSON.stringify(template)),
          saveReleaseRule(db, batch, id, chosen),
        ]),
      );
      if (published.meta.changes !== 1) return conflict();
      return Response.json({ published: true });
    }
    if (!row) return conflict();
    if (!faculty && action === "submit") {
      if (typeof source !== "string" || !source.trim() || source.length > 32000)
        return error("Submit between 1 and 32,000 characters.");
      const saved = yield* change(
        `INSERT OR IGNORE INTO submissions(batch,lab_id,student,source,received,state)
        SELECT batch,lab_id,?,?,unixepoch('subsec')*1000,'queued' FROM labs WHERE batch=? AND lab_id=? AND deadline>unixepoch('subsec')*1000`,
        student,
        source,
        batch,
        id,
      );
      if (!saved) return conflict();
      // Simulate the provider being offline on the first attempt.
      background(
        Effect.runPromise(
          change(
            "UPDATE submissions SET state='paused' WHERE batch=? AND lab_id=? AND student=? AND state='queued'",
            ...key,
          ),
        ),
      );
      return Response.json({ received: true }, { status: 201 });
    }
    if (!faculty) return error("Faculty only", 403);
    if (action === "skip") {
      if (
        typeof test !== "number" ||
        !Number.isInteger(test) ||
        test < 0 ||
        test >= lab.tests.length
      )
        return error("Choose a test to skip.");
      if (
        !(yield* Effect.tryPromise(() => skipTest(db, batch, id, test, user)))
      )
        return conflict();
      return Response.json({ ok: true });
    }
    if (!submission) return conflict();
    if (action === "retry") {
      const grade = simulate(submission.source, lab);
      if (
        !(yield* change(
          `UPDATE submissions SET state=?,score=?,verdicts=? WHERE batch=? AND lab_id=? AND student=? AND state IN ('paused','queued')`,
          grade ? "graded" : "unsupported",
          grade?.score ?? null,
          grade ? JSON.stringify(grade.verdicts) : null,
          ...key,
        ))
      )
        return conflict();
    } else if (action === "override") {
      if (
        typeof score !== "number" ||
        !Number.isInteger(score) ||
        score < 0 ||
        score > maximum ||
        typeof reason !== "string" ||
        !reason.trim() ||
        reason.length > 1000
      )
        return error("Enter valid marks and an explanation.");
      if (
        !(yield* Effect.tryPromise(() =>
          changeScore(db, key, score, reason.trim(), skipped.size),
        ))
      )
        return conflict();
    } else if (action === "release") {
      if (rule !== "manual") return error("These marks share themselves.", 409);
      if (
        !(yield* change(
          "UPDATE submissions SET state='released' WHERE batch=? AND lab_id=? AND student=? AND state='graded'",
          ...key,
        ))
      )
        return conflict();
    } else return error("Invalid action", 403);
    return Response.json({ ok: true });
  });
}
