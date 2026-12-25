export const DEMO_HOSTNAME = "dojo.easelabs.in";

// "ACME" is the binding name. Visitors only see "Dojo Labs".
export const registrySql = `INSERT INTO colleges VALUES ('${DEMO_HOSTNAME}', 'Dojo Labs', 'ACME')
ON CONFLICT(hostname) DO UPDATE SET name=excluded.name;
`;

// Running it again replaces both passwords and signs everyone out.
export const accountSql = (hashes) =>
  Object.entries(hashes)
    .map(([role, hash]) => {
      const name = role === "student" ? "Dojo Student" : "Dojo Faculty";
      return `INSERT INTO user (id,name,email,emailVerified,createdAt,updatedAt)
VALUES ('${role}','${name}','${role}@example.test',1,unixepoch()*1000,unixepoch()*1000)
ON CONFLICT(id) DO UPDATE SET name=excluded.name;
INSERT INTO account (id,accountId,providerId,userId,password,createdAt,updatedAt)
VALUES ('${role}','${role}','credential','${role}','${hash}',unixepoch()*1000,unixepoch()*1000)
ON CONFLICT(id) DO UPDATE SET password=excluded.password, updatedAt=excluded.updatedAt;
INSERT OR IGNORE INTO members VALUES ('${role}','Batch A','${role}');
`;
    })
    .join("") + "DELETE FROM session;\n";
