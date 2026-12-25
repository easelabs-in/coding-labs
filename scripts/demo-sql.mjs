export const DEMO_HOSTNAME = "dojo.easelabs.in";

export const registrySql = `INSERT OR IGNORE INTO colleges VALUES ('${DEMO_HOSTNAME}', 'ACME', 'ACME');
`;

// Running it again replaces both passwords and signs everyone out.
export const accountSql = (hashes) =>
  Object.entries(hashes)
    .map(
      ([
        role,
        hash,
      ]) => `INSERT OR IGNORE INTO user (id,name,email,emailVerified,createdAt,updatedAt)
VALUES ('${role}','ACME ${role === "student" ? "Student" : "Faculty"}','${role}@example.test',1,unixepoch()*1000,unixepoch()*1000);
INSERT INTO account (id,accountId,providerId,userId,password,createdAt,updatedAt)
VALUES ('${role}','${role}','credential','${role}','${hash}',unixepoch()*1000,unixepoch()*1000)
ON CONFLICT(id) DO UPDATE SET password=excluded.password, updatedAt=excluded.updatedAt;
INSERT OR IGNORE INTO members VALUES ('${role}','Batch A','${role}');
`,
    )
    .join("") + "DELETE FROM session;\n";
