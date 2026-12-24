// Test-only students, one batch for each draft test so parallel tests never share work.
const batches = ["offline", "takeover", "stale", "submitted", "isolation"];
const snapshot = JSON.stringify({
  title: "Reverse a line",
  prompt: "Read one line and print it in reverse order.",
  starter: "print(input()[::-1].lower())",
  tests: [{ input: "abc", expected: "cba\n", marks: 3, hidden: false }],
}).replaceAll("'", "''");

export function testDrafts(hash) {
  // "deadline" starts unpublished so its test can choose a short deadline.
  return [...batches, "deadline"]
    .map((batch) => {
      const users = ["student", "faculty"]
        .map((role) => {
          const id = `${batch}-${role}`;
          return `
    INSERT OR IGNORE INTO user (id,name,email,emailVerified,createdAt,updatedAt)
    VALUES ('${id}','Test ${id}','${id}@example.test',1,unixepoch()*1000,unixepoch()*1000);
    INSERT OR IGNORE INTO account (id,accountId,providerId,userId,password,createdAt,updatedAt)
    VALUES ('${id}','${id}','credential','${id}','${hash}',unixepoch()*1000,unixepoch()*1000);
    INSERT OR IGNORE INTO members VALUES ('${id}','Drafts ${batch}','${role}');`;
        })
        .join("");
      return batches.includes(batch)
        ? users +
            `
    INSERT OR IGNORE INTO labs VALUES ('Drafts ${batch}','reverse',unixepoch('now','+1 day')*1000,'${snapshot}');`
        : users;
    })
    .join("");
}
