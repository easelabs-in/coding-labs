![Coding Labs by EaseLabs](assets/coding-labs.png)

Coding Labs is a workspace for college Python labs. Each college has its own web address, student accounts and database.

[Product rules](PRODUCT.md) · [Implementation plan](IMPLEMENTATION.md)

## Run locally

The demo includes two colleges. Sign in with the same email at both and see how each keeps its accounts separate. The demo does not yet include assignments or grading.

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
