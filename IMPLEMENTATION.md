# Coding Labs

Build one Python assignment from publication to grading. Prove two colleges can use it without seeing each other's data.

## 1. Isolate two colleges

- [x] Set up pnpm, React, Vite, TanStack Router and Query, UI SDK, and a Cloudflare Worker. Use Effect for backend logic. Start with Hono for HTTP.
- [x] Seed two local subdomains, one central D1 registry and one D1 database per college. Use fictional data.
- [x] Resolve the college by hostname before Better Auth email login. Reject unknown hosts. Test that college A's session cannot read college B's records.
- [ ] Verify a deployed Worker can reach a newly provisioned database.

## 2. Ship the first demo

- [x] Let faculty publish one assignment to a batch with a deadline. Freeze problems, tests and marks.
- [x] Run Python in the browser with samples and interactive input. Save drafts and restore after refresh.
- [x] Accept one final submission. Confirm storage before grading. Reject duplicates.
- [x] Simulate grading with exact output matching and weighted tests. Hide private test data. Retry an outage without awarding zero.
- [x] Let faculty override 3/10 to 5/10 with a required explanation. Publish the result. Verify the student sees 50%.
- [x] Add the walkthrough to pull request CI. Document one local startup command and one reset command. Require no paid credentials.

## 3. Make submissions reliable

- [ ] Show local, syncing and server-saved states. Allow one editor. Preserve offline drafts for manual recovery.
- [ ] Auto-submit the latest server draft at the deadline. Test simultaneous manual submission. Record zero for students who never started.
- [ ] Support reopening with a reason, personal deadlines and late enrollment.
- [x] Grade in the background behind a provider interface. Pause at the monthly college limit. Retry service failures three times, then flag for review.
- [ ] Connect a managed grading provider. Schedule a sweep so queued work resumes without page visits.
- [ ] Test result release rules and faulty test exclusions. Reduce the maximum, cap overrides and flag them for review.

## 4. Run a college

- [ ] Add email invitations, CSV imports, reusable batches, course modules, R2 files, archives and grade exports.
- [ ] Build a separate admin app for provisioning, quotas and upgrades. Keep student records inaccessible to platform admins.
- [ ] Upgrade all colleges in one operation. Retry only failures. Test restore.

## 5. Release the application

- [ ] Verify licenses, remove private data, scan for secrets and document self-hosting.
- [ ] Test a clean installation, a 46-minute editing session and simultaneous deadline submissions. Publish measured results.
