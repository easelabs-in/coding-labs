# Open a pull request

Keep each pull request (PR) focused on one change. Never push directly to `main`.

1. Create a branch from the latest `main`. Use a short name like `fix/duplicate-submit`. Use a fork if you lack write access.
2. Follow [Run locally](LOCAL_DEVELOPMENT.md). Run `pnpm test` for code changes. For docs only, check the links and instructions.
3. Review your diff. Remove secrets, real student data and unrelated edits.
4. Commit and push your branch. On GitHub, choose **Compare & pull request**. Set the base to `easelabs-in/coding-labs:main`.
5. Fill in the [PR template](.github/pull_request_template.md). Delete unused sections. Open the PR and check the test results.

## What to write

Name the outcome in the title. For example, **Reject a second submission for the same assignment**.

Use one short sentence for the problem and one for the change. List the checks you ran and their results. Say what you skipped and why.

## Evidence by change type

Include every section that applies. A UI bug needs both screenshots and reproduction steps.

### Frontend or UI

- Attach **Before** and **After** screenshots. Use the same screen, browser size and demo data on both branches.
- For a new screen, show the old entry point and the new screen. Include phone and desktop pairs if the layout changes on both.
- If the screen looks the same, still include the pair and say which interaction you tested.

### Bug fix

- List the starting role, data and environment.
- Number the exact steps to reproduce the bug on the base branch.
- Give the expected result, actual result and result after the fix. Name the test that catches the bug or explain how you checked it manually.

### Backend, server or database

- Name the affected endpoint, job or query. Show how to repeat the check with fictional data.
- Report the performance impact. Compare the base and PR branches with the same data, environment and workload. Include the command, run count, units and before/after values.
- Use a relevant measure such as response time, database reads or query count. Report regressions too. If no execution path changes, say why a comparison does not apply. Never claim a speedup without measurements.
- Mention changes to access, college isolation or stored data. For migrations, include rollout and recovery steps.

### Documentation only

List the pages, links or commands you checked.
