import { simulator, type GradingProvider } from "./provider";

// The first attempt and three retries.
export const MAX_ATTEMPTS = 4;
export const RETRY_DELAYS = [2_000, 10_000, 30_000];
// An attempt that has not finished when its lease ends is treated as dead.
export const LEASE = 60_000;
const TIMEOUT = 20_000;
const BATCH_SIZE = 10;

type Key = [batch: string, lab: string, student: string];
type Options = {
  provider?: GradingProvider;
  now?: () => number;
  timeout?: number;
};

const WAITING = "state IN ('queued','paused')";
const MATCH = "batch=? AND lab_id=? AND student=?";
const SAME_JOB =
  "j.batch=submissions.batch AND j.lab_id=submissions.lab_id AND j.student=submissions.student";
const AT_LIMIT = `(SELECT count(*) FROM grading_charges WHERE month=?1) >= (SELECT monthly FROM grading_limit)
  AND NOT EXISTS (SELECT 1 FROM grading_jobs j WHERE ${SAME_JOB} AND j.lease_until>?2)`;
// Usage is counted by UTC calendar month.
const month = (time: number) => new Date(time).toISOString().slice(0, 7);

// Run every job that is due. Safe to call from any number of requests at once.
export async function gradePending(db: D1Database, options: Options = {}) {
  const now = options.now ?? Date.now;
  const waiting = await db
    .prepare(`SELECT 1 FROM submissions WHERE ${WAITING} LIMIT 1`)
    .first();
  if (!waiting) return;
  const time = now();
  await db.batch([
    db.prepare(
      `INSERT OR IGNORE INTO grading_jobs(batch,lab_id,student)
      SELECT batch,lab_id,student FROM submissions WHERE ${WAITING}`,
    ),
    // A job whose last allowed attempt died without reporting back.
    db
      .prepare(
        `UPDATE grading_jobs SET cause='service', token=NULL, lease_until=NULL
        WHERE attempts>=? AND coalesce(lease_until,0)<=?
        AND EXISTS (SELECT 1 FROM submissions s WHERE s.batch=grading_jobs.batch AND s.lab_id=grading_jobs.lab_id AND s.student=grading_jobs.student AND s.${WAITING})`,
      )
      .bind(MAX_ATTEMPTS, time),
    db
      .prepare(
        `UPDATE submissions SET state='unsupported' WHERE ${WAITING}
        AND EXISTS (SELECT 1 FROM grading_jobs j WHERE ${SAME_JOB} AND j.attempts>=? AND coalesce(j.lease_until,0)<=?)`,
      )
      .bind(MAX_ATTEMPTS, time),
    // Show the limit on waiting work, and clear it once there is room again.
    // Only rows whose state changes are written.
    db
      .prepare(
        `UPDATE submissions SET state=iif(${AT_LIMIT},'paused','queued')
        WHERE ${WAITING} AND state<>iif(${AT_LIMIT},'paused','queued')`,
      )
      .bind(month(time), time),
  ]);
  const due = await db
    .prepare(
      `SELECT j.batch,j.lab_id,j.student FROM grading_jobs j JOIN submissions s
      ON s.batch=j.batch AND s.lab_id=j.lab_id AND s.student=j.student
      WHERE s.state='queued' AND j.next_attempt<=? AND coalesce(j.lease_until,0)<=?
      ORDER BY s.received LIMIT ?`,
    )
    .bind(time, time, BATCH_SIZE)
    .all<{ batch: string; lab_id: string; student: string }>();
  for (const job of due.results)
    await attempt(db, [job.batch, job.lab_id, job.student], options);
}

async function attempt(db: D1Database, key: Key, options: Options) {
  const now = options.now ?? Date.now;
  const provider = options.provider ?? simulator;
  const token = crypto.randomUUID();
  const start = now();
  // One statement, so two callers cannot claim the same job or the last place
  // under the limit. Running attempts hold a place until they finish.
  const claim = await db
    .prepare(
      `UPDATE grading_jobs SET token=?, lease_until=?, attempts=attempts+1
      WHERE ${MATCH} AND attempts<? AND next_attempt<=? AND coalesce(lease_until,0)<=?
      AND EXISTS (SELECT 1 FROM submissions s WHERE s.batch=? AND s.lab_id=? AND s.student=? AND s.${WAITING})
      AND (SELECT count(*) FROM grading_charges WHERE month=?)
        + (SELECT count(*) FROM grading_jobs WHERE lease_until>?)
        < (SELECT monthly FROM grading_limit)`,
    )
    .bind(
      token,
      start + LEASE,
      ...key,
      MAX_ATTEMPTS,
      start,
      start,
      ...key,
      month(start),
      start,
    )
    .run();
  if (claim.meta.changes !== 1) return;
  const work = await db
    .prepare(
      `SELECT s.source, l.snapshot, j.attempts FROM submissions s
      JOIN labs l ON l.batch=s.batch AND l.lab_id=s.lab_id
      JOIN grading_jobs j ON j.batch=s.batch AND j.lab_id=s.lab_id AND j.student=s.student
      WHERE s.batch=? AND s.lab_id=? AND s.student=?`,
    )
    .bind(...key)
    .first<{ source: string; snapshot: string; attempts: number }>();
  if (!work) return;
  let grade;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    grade = await Promise.race([
      provider.grade(work.source, JSON.parse(work.snapshot).tests),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(Error("Grading timed out")),
          options.timeout ?? TIMEOUT,
        );
      }),
    ]);
  } catch (cause) {
    console.error("Grading attempt failed", cause);
    const last = work.attempts >= MAX_ATTEMPTS;
    await db.batch([
      db
        .prepare(
          `UPDATE submissions SET state='unsupported' WHERE ${MATCH} AND ${WAITING} AND ?
          AND EXISTS (SELECT 1 FROM grading_jobs j WHERE ${SAME_JOB} AND j.token=?)`,
        )
        .bind(...key, last ? 1 : 0, token),
      db
        .prepare(
          `UPDATE grading_jobs SET token=NULL, lease_until=NULL, next_attempt=?, cause=? WHERE token=?`,
        )
        .bind(
          now() + (RETRY_DELAYS[work.attempts - 1] ?? 0),
          last ? "service" : null,
          token,
        ),
    ]);
    return;
  } finally {
    clearTimeout(timer);
  }
  const end = now();
  // Only the holder of the lease can store a result. The batch is one transaction.
  const owned = `EXISTS (SELECT 1 FROM grading_jobs j WHERE ${SAME_JOB} AND j.token=? AND j.lease_until>?)`;
  await db.batch([
    ...(grade
      ? [
          // One charge per graded submission. Failures and waiting are free.
          db
            .prepare(
              `INSERT OR IGNORE INTO grading_charges(batch,lab_id,student,month)
              SELECT batch,lab_id,student,? FROM submissions WHERE ${MATCH} AND ${WAITING} AND ${owned}`,
            )
            .bind(month(end), ...key, token, end),
        ]
      : []),
    db
      .prepare(
        `UPDATE submissions SET state=?, score=?, verdicts=? WHERE ${MATCH} AND ${WAITING} AND ${owned}`,
      )
      .bind(
        grade ? "graded" : "unsupported",
        grade?.score ?? null,
        grade ? JSON.stringify(grade.verdicts) : null,
        ...key,
        token,
        end,
      ),
    db
      .prepare(
        "UPDATE grading_jobs SET token=NULL, lease_until=NULL, cause=? WHERE token=?",
      )
      .bind(grade ? null : "unsupported", token),
  ]);
}

// Faculty retry of a flagged submission, with a fresh set of attempts.
export async function requeue(db: D1Database, ...key: Key) {
  const results = await db.batch([
    db
      .prepare(
        `UPDATE grading_jobs SET attempts=0, next_attempt=0, token=NULL, lease_until=NULL, cause=NULL
        WHERE ${MATCH} AND EXISTS (SELECT 1 FROM submissions s WHERE s.batch=? AND s.lab_id=? AND s.student=? AND s.state='unsupported')`,
      )
      .bind(...key, ...key),
    db
      .prepare(
        `UPDATE submissions SET state='queued' WHERE ${MATCH} AND state='unsupported'`,
      )
      .bind(...key),
  ]);
  return results[1].meta.changes === 1;
}
