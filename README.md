![Coding Labs by EaseLabs](assets/coding-labs.png)

Coding Labs is a planned open-source platform for colleges to teach Python, run practicals and grade assignments.

[Product rules](PRODUCT.md) · [Implementation plan](IMPLEMENTATION.md)

## Run locally

The first demo supports student sign-in and sign-out across two isolated colleges. Assignments and grading are still planned.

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
