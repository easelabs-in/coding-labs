// Release rules and skipped tests. Marks are recalculated on every read, so the
// published snapshot and the stored grades are never rewritten.

export const releaseRules = ["immediate", "deadline", "manual"] as const;
export type ReleaseRule = (typeof releaseRules)[number];
export const isReleaseRule = (value: unknown): value is ReleaseRule =>
  releaseRules.includes(value as ReleaseRule);

export function isReleased(state: string, rule: ReleaseRule, deadline: number) {
  return (
    state === "released" ||
    (state === "graded" &&
      (rule === "immediate" || (rule === "deadline" && Date.now() >= deadline)))
  );
}

export function countedMarks(
  tests: { marks: number }[],
  skipped: Set<number>,
  verdicts?: boolean[],
) {
  return tests.reduce(
    (sum, test, i) =>
      sum + (skipped.has(i) || (verdicts && !verdicts[i]) ? 0 : test.marks),
    0,
  );
}

// Takes batch, lab, batch, lab, batch, lab, student.
export const resultSettingsSql = `SELECT
  (SELECT rule FROM release_rules WHERE batch=? AND lab_id=?) AS rule,
  (SELECT json_group_array(test) FROM (SELECT test FROM exclusions WHERE batch=? AND lab_id=? ORDER BY test)) AS skipped,
  (SELECT restored FROM score_reviews WHERE batch=? AND lab_id=? AND student=?) AS review`;

// Takes student, student, batch.
export const assignmentListSql = `SELECT l.lab_id AS id, json_extract(l.snapshot,'$.title') AS title, l.deadline, s.state,
  COALESCE(r.rule,'manual') AS rule,
  (SELECT count(*) FROM exclusions e WHERE e.batch=l.batch AND e.lab_id=l.lab_id)
    = json_array_length(l.snapshot,'$.tests') AS allSkipped,
  EXISTS(SELECT 1 FROM score_reviews f WHERE f.batch=l.batch AND f.lab_id=l.lab_id AND f.student=?) AS doubleCheck
  FROM labs l
  LEFT JOIN submissions s ON s.batch=l.batch AND s.lab_id=l.lab_id AND s.student=?
  LEFT JOIN release_rules r ON r.batch=l.batch AND r.lab_id=l.lab_id
  WHERE l.batch=? ORDER BY l.deadline DESC`;

export type AssignmentRow = {
  id: string;
  title: string;
  deadline: number;
  state: string | null;
  rule: ReleaseRule;
  allSkipped: number;
  doubleCheck: number;
};

export const listedAssignment = (
  { rule, allSkipped, doubleCheck, state, ...item }: AssignmentRow,
  faculty: boolean,
) => ({
  ...item,
  state: state && isReleased(state, rule, item.deadline) ? "released" : state,
  doubleCheck: faculty && Boolean(allSkipped || doubleCheck),
});

// Runs straight after the lab insert, in the same transaction.
export const saveReleaseRule = (
  db: D1Database,
  batch: string,
  lab: string,
  rule: ReleaseRule,
) =>
  db
    .prepare("INSERT INTO release_rules SELECT ?,?,? WHERE changes()=1")
    .bind(batch, lab, rule);

// Flags changed scores before recording the skip. Repeating a skip does nothing.
export async function skipTest(
  db: D1Database,
  batch: string,
  lab: string,
  test: number,
  faculty: string,
) {
  const [, skipped] = await db.batch([
    db
      .prepare(
        `INSERT INTO score_reviews
        SELECT batch,lab_id,student,0 FROM submissions
        WHERE batch=? AND lab_id=? AND override IS NOT NULL
        AND NOT EXISTS(SELECT 1 FROM exclusions WHERE batch=? AND lab_id=? AND test=?)
        ON CONFLICT DO UPDATE SET restored=0`,
      )
      .bind(batch, lab, batch, lab, test),
    db
      .prepare(
        "INSERT OR IGNORE INTO exclusions VALUES (?,?,?,?,unixepoch('subsec')*1000)",
      )
      .bind(batch, lab, test, faculty),
  ]);
  return skipped.meta.changes === 1;
}

// Counts a skipped test again. Stored grades and changed scores were never
// rewritten, so removing the row restores them. A test worth marks changes what
// every changed score is worth, so those are flagged. Repeating does nothing.
export async function restoreTest(
  db: D1Database,
  batch: string,
  lab: string,
  test: number,
  marks: number,
) {
  const [, restored] = await db.batch([
    db
      .prepare(
        `INSERT INTO score_reviews
        SELECT batch,lab_id,student,1 FROM submissions
        WHERE batch=? AND lab_id=? AND override IS NOT NULL AND ?>0
        AND EXISTS(SELECT 1 FROM exclusions WHERE batch=? AND lab_id=? AND test=?)
        ON CONFLICT DO UPDATE SET restored=1`,
      )
      .bind(batch, lab, marks, batch, lab, test),
    db
      .prepare("DELETE FROM exclusions WHERE batch=? AND lab_id=? AND test=?")
      .bind(batch, lab, test),
  ]);
  return restored.meta.changes === 1;
}

// A flagged score stays editable after release so faculty can check it.
export async function changeScore(
  db: D1Database,
  key: string[],
  score: number,
  reason: string,
  seenSkips: string,
) {
  const [changed] = await db.batch([
    db
      .prepare(
        `UPDATE submissions SET override=?, reason=? WHERE batch=? AND lab_id=? AND student=?
        AND (state='graded' OR (state='released' AND EXISTS(SELECT 1 FROM score_reviews f
          WHERE f.batch=submissions.batch AND f.lab_id=submissions.lab_id AND f.student=submissions.student)))
        AND (SELECT json_group_array(test) FROM (SELECT test FROM exclusions e
          WHERE e.batch=submissions.batch AND e.lab_id=submissions.lab_id ORDER BY test))=?`,
      )
      .bind(score, reason, ...key, seenSkips),
    db
      .prepare(
        "DELETE FROM score_reviews WHERE batch=? AND lab_id=? AND student=? AND changes()=1",
      )
      .bind(...key),
  ]);
  return changed.meta.changes === 1;
}
