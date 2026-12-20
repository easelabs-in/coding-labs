# Run locally

Use Node.js 24, pnpm 12.29.0 and Chromium. No cloud account or paid credentials are needed.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Use separate browser profiles for `faculty@example.test` and `student@example.test`. Both use the password for their college.

| Local site | Demo password |
| --- | --- |
| [North College](http://north.localhost:8787) | `north-demo-2026` |
| [South College](http://south.localhost:8787) | `south-demo-2026` |

## Try one lab

1. As faculty, set a future deadline and publish **Reverse a line** to Batch A. This locks both tests and their marks.
2. As the student, run the sample. Try **Run with input** and enter `Labs`. Edit the code and refresh to restore the local draft.
3. Submit `print(input()[::-1].lower())` once. The server saves it before the simulated grading outage.
4. As faculty, select **Retry grading**. The sample passes. The hidden test fails because the code changes uppercase letters to lowercase.
5. Change 3/10 to 5/10. Explain why, save the override and release the result.
6. As the student, check the 50% result and explanation.

Practice runs real Python in a browser worker. Only run code you trust. Grading compares recorded output for four demo programs. Removing `.lower()` earns 10/10. Echoing input with `print(input())` or omitting the newline with `print(input()[::-1], end='')` earns zero. Other programs stay ungraded.

## Reset

Stop the server and run `pnpm reset` to erase both local demo databases and the local registry. Start again with `pnpm dev`. Drafts stay in browser storage. Clear site data to remove them.

## Test

```sh
pnpm exec playwright install chromium --only-shell
pnpm test
```

Tests use separate local databases. They cover college isolation and the full lab walkthrough. The same commands run on pull requests.
