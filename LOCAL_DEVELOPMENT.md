# Run locally

Use Node.js 24, pnpm 12.29.0 and Chromium. No cloud account or paid credentials are needed.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [ACME](http://acme.localhost:8787). Use separate browser profiles for the student and faculty accounts.

| Email | Password |
| --- | --- |
| `student@example.test` | `acme-demo-2026` |
| `faculty@example.test` | `acme-demo-2026` |

Setup adds missing tables and demo records on startup. Existing deadlines, submissions and marks stay unchanged. ACME uses its own local storage. Earlier college data stays in the old storage directory.

| Assignment | Initial state |
| --- | --- |
| Reverse a line | Open for seven days |
| Square an integer | Submitted and waiting for faculty to retry grading |
| Count words | Result released with 10/10 |

## Try one lab

1. Open **Reverse a line** as the student.
2. As the student, run the sample. Try **Run with input** and enter `Labs`. Edit the code and refresh to restore the local draft.
3. Submit `print(input()[::-1].lower())` once. The server saves it before the simulated grading outage.
4. As faculty, select **Retry grading**. The sample passes. The hidden test fails because the code changes uppercase letters to lowercase.
5. Change 3/10 to 5/10. Explain why, select **Change score**, then **Share marks now**.
6. As the student, check the 50% result and explanation.

Practice runs real Python in a browser worker. Only run code you trust. For **Reverse a line**, grading compares recorded output for four demo programs. Removing `.lower()` earns 10/10. Echoing input with `print(input())` or omitting the newline with `print(input()[::-1], end='')` earns zero. Other programs stay ungraded.

## Sharing marks and skipping tests

Faculty choose **Share marks** when publishing. The demo assignments use **I'll do it**.

| Choice | Students see marks |
| --- | --- |
| Right away | As soon as grading finishes |
| After deadline | Once the deadline passes and grading has finished |
| I'll do it | After faculty select **Share marks now** |

The server checks the rule on every request, so no scheduled job is needed. With the first two choices, faculty can still change a score after students see it.

Faculty can select **Skip this test** on a published assignment. This cannot be undone. The test stops counting for everyone, and a changed score is capped at the new maximum. **Double-check** marks a changed score until faculty save it again, or an assignment with every test skipped.

## Reset

Stop the server and run `pnpm reset` to recreate the ACME database and its local registry. Start again with `pnpm dev`. Drafts stay in browser storage. Clear site data to remove them.

## Test

```sh
pnpm exec playwright install chromium --only-shell
pnpm test
```

Tests use separate local databases. They cover college isolation and the full lab walkthrough. The same commands run on pull requests.
