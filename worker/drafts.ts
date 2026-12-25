import { Effect } from "effect";

type Draft = {
  editor: string;
  source: string | null;
  revision: number;
  saved: number | null;
};

// A draft accepts writes only before its deadline and before submission.
const open = `EXISTS (SELECT 1 FROM labs l WHERE l.batch=? AND l.lab_id=? AND l.deadline>unixepoch('subsec')*1000)
  AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.batch=? AND s.lab_id=? AND s.student=?)`;

const error = (message: string, status = 400) =>
  Response.json({ error: message }, { status });

// Drafts belong to their student. Faculty have no read or write path.
export function draftRequest(db: D1Database, user: string, request: Request) {
  return Effect.gen(function* () {
    const query = <T>(sql: string, ...args: unknown[]) =>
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
    const member = yield* query<{ batch: string; role: string }>(
      "SELECT batch, role FROM members WHERE user_id=?",
      user,
    );
    if (member?.role !== "student") return error("Students only", 403);
    const { batch } = member;
    const id = new URL(request.url).searchParams.get("id") ?? "reverse";
    const key = [batch, id, user];
    const read = query<Draft>(
      "SELECT editor,source,revision,saved FROM drafts WHERE batch=? AND lab_id=? AND student=?",
      ...key,
    );
    if (request.method === "GET") return Response.json({ draft: yield* read });
    if (request.method !== "POST") return error("Invalid method", 405);
    if (
      request.headers.get("Origin") !== new URL(request.url).origin ||
      !request.headers.get("Content-Type")?.startsWith("application/json")
    )
      return error("Invalid origin or format", 403);
    const body = yield* Effect.promise(() =>
      request.json<Record<string, unknown>>().catch(() => null),
    );
    const { editor, takeover, source, revision } = body ?? {};
    if (
      typeof editor !== "string" ||
      !editor ||
      editor.length > 64 ||
      (source !== undefined &&
        (typeof source !== "string" ||
          source.length > 32000 ||
          !Number.isSafeInteger(revision)))
    )
      return error("Invalid draft");
    const openArgs = [batch, id, batch, id, user];
    // The first editor to open an assignment holds it until another takes over.
    let draft = yield* read;
    if (!draft || (takeover === true && draft.editor !== editor)) {
      yield* change(
        `INSERT INTO drafts(batch,lab_id,student,editor) SELECT ?,?,?,? WHERE ${open}
        ON CONFLICT DO ${takeover === true ? "UPDATE SET editor=excluded.editor" : "NOTHING"}`,
        ...key,
        editor,
        ...openArgs,
      );
      draft = yield* read;
    }
    // Holder and revision are checked by the write itself, so a stale editor cannot win a race.
    const written =
      source !== undefined &&
      (yield* change(
        `UPDATE drafts SET source=?, revision=revision+1, saved=unixepoch('subsec')*1000
        WHERE batch=? AND lab_id=? AND student=? AND editor=? AND revision=? AND ${open}`,
        source,
        ...key,
        editor,
        revision,
        ...openArgs,
      ));
    if (source !== undefined) draft = yield* read;
    const writable = yield* query<{ open: number }>(
      `SELECT ${open} AS open`,
      ...openArgs,
    );
    const closed = !writable?.open;
    // A repeated write of the stored text succeeds, so a lost response can be retried.
    const rejected =
      source !== undefined &&
      !written &&
      !(draft?.editor === editor && draft.source === source);
    return Response.json(
      { draft, closed },
      { status: rejected || closed ? 409 : 200 },
    );
  });
}
