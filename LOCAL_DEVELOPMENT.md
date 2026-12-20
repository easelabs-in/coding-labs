# Run locally

**The current demo covers sign-in and account isolation.** Try the same email at two colleges with different passwords. Assignments and grading aren't available yet.

Use Node.js 24 and pnpm 12.29.0.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Use `student@example.test` at either college.

| Local site | Demo password |
| --- | --- |
| [North College](http://north.localhost:8787) | `north-demo-2026` |
| [South College](http://south.localhost:8787) | `south-demo-2026` |

Setup creates a local signing secret, a college directory and two local D1 databases. The demo credentials and database IDs are for local use only. Restart the command after editing the frontend.

## Test isolation

```sh
pnpm exec playwright install chromium --only-shell
pnpm test
```

The browser tests copy a signed-in session to the other college and verify that access is denied. They also check passwords, sign-out and unknown college addresses.
