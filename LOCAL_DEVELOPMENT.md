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
| Square an integer | Needs a look, after a grading service failure |
| Count words | Result released with 10/10 |

## Try one lab

1. Open **Reverse a line** as the student.
2. As the student, run the sample. Try **Run with input** and enter `Labs`. Edit the code and refresh to restore the local draft.
3. Submit `print(input()[::-1].lower())` once. The server saves it, then grades it in the background.
4. As faculty, check the 3/10 score. The sample passes. The hidden test fails because the code changes uppercase letters to lowercase.
5. Change 3/10 to 5/10. Explain why, select **Change score**, then **Share marks now**.
6. As the student, check the 50% result and explanation.

Practice runs real Python in a browser worker. Only run code you trust. For **Reverse a line**, grading compares recorded output for four demo programs. Removing `.lower()` earns 10/10. Echoing input with `print(input())` or omitting the newline with `print(input()[::-1], end='')` earns zero. Other programs need faculty review and stay ungraded. To try a faculty retry, open **Square an integer** and select **Try again**.

If your demo data is from an earlier version, its **Square an integer** submission is graded on the first page load. Reset to see it flagged.

## Grading queue

Grading uses the recorded-output simulator. No provider is connected.

| Label | Meaning |
| --- | --- |
| In line | Saved and waiting to be graded or retried |
| On hold | The college has used this month's grading. No retries are used while waiting |
| Needs a look | Needs faculty review. Ungraded. The service failed four times, or the simulator does not know the program. Faculty can retry |

A failed attempt is retried after 2, 10 and 30 seconds, at the earliest. An attempt that dies is picked up after 60 seconds and counts as one of the four.

**How queued work resumes locally:** the queue is stored in D1. It runs after a submission, a faculty retry and every signed-in load of a lab, including the 4 second refresh of an open page. If every page is closed, work waits until someone in that college opens one. Restarting `pnpm dev` keeps the queue.

**A deployed version still needs:** a Cron Trigger or Queue that runs the queue for every college without page visits, a real provider behind `worker/provider.ts` and a way for platform admins to set limits. Long provider calls may also need a Queue consumer, because a Worker can stop background work shortly after it responds.

The limit is 1000 graded submissions per college per UTC month. Each submission is counted once, when it is graded. To try the pause, stop the server, set the limit and start again:

```sh
pnpm exec wrangler d1 execute ACME --local --persist-to .wrangler/demo --command "UPDATE grading_limit SET monthly=0"
```

Set it back to 1000 the same way. No setting forces service failures. Tests pass a failing provider to the grading code.

## Sharing marks and skipping tests

Faculty choose **Share marks** when publishing. The demo assignments use **I'll do it**.

| Choice | Students see marks |
| --- | --- |
| Right away | As soon as grading finishes |
| After deadline | Once the deadline passes and grading has finished |
| I'll do it | After faculty select **Share marks now** |

The server checks the rule on every request, so no scheduled job is needed. With the first two choices, faculty can still change a score after students see it.

Faculty can select **Skip this test** on a published assignment. The test stops counting for everyone, and a changed score is capped at the new maximum. **Count this test** undoes it: marks and the maximum return, and a capped score goes back to what faculty entered. **Double-check** marks a changed score until faculty save it again, or an assignment with every test skipped.

## Reset

Stop the server and run `pnpm reset` to recreate the ACME database and its local registry. Start again with `pnpm dev`. Drafts stay in browser storage. Clear site data to remove them.

## Test

```sh
pnpm exec playwright install chromium --only-shell
pnpm test
```

Tests use separate local databases. They cover college isolation, the full lab walkthrough and the grading queue rules. The same commands run on pull requests.
