// Splits our own SQL files. Statements end with ";" at the end of a line.
export const statements = (sql: string) =>
  sql
    .replace(/^\s*--.*$/gm, "")
    .split(/;\s*$/m)
    .map((statement) => statement.trim())
    .filter(Boolean);

// One batch is one transaction, so nobody sees a half reset demo.
export const runSql = (db: D1Database, ...files: string[]) =>
  db.batch(files.flatMap(statements).map((statement) => db.prepare(statement)));
