# Deploy the Dojo Labs demo

The demo runs at `dojo.easelabs.in` from `wrangler.demo.jsonc`. GitHub publishes it from `main` after a person approves. NORTH and SOUTH stay local. The site shows the name Dojo Labs. `acme` in the database and binding names is internal.

## Cloud resources

| Resource      | Name                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------ |
| Worker        | `dojo-demo`                                                                                            |
| D1 databases  | `dojo-demo-registry`, `dojo-demo-acme`                                                                 |
| Custom domain | `dojo.easelabs.in` (Cloudflare adds the DNS record and certificate)                                    |
| Cron Triggers | Every minute for grading. `0 * * * *` (every hour) for the reset                                       |
| Rate limit    | 10 sign-in attempts per minute for each IP address. Cloudflare counts loosely, so more can get through |
| Secrets       | `BETTER_AUTH_SECRET`, `DEMO_PASSCODE`                                                                  |

The demo is set up for the free Workers plan, which allows 10 ms of CPU time for each request. To fit, it checks passwords with salted SHA-256 (`DEMO_PASSWORDS`) instead of the slow default. This is safe only for the long random passwords from `pnpm demo seed`. A site with real accounts needs Workers Paid and the default. The free plan's daily limits are shared by every app in the account.

The API token needs Workers Scripts Edit, D1 Edit, Account Settings Read, and Workers Routes Edit on `easelabs.in` only.

## Publish

1. Merge a pull request into `main`.
2. The **Publish demo** workflow runs the tests.
3. Open the run under **Actions**, select **Review deployments**, then **Approve and deploy**.

It then applies new migrations and deploys. The `demo` environment holds `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, and only `main` can use it. Replace the token there before it expires.

## First deploy by hand

Set `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in your shell. Do not write the token to a file in this repository.

```sh
git switch main && git pull
pnpm install --frozen-lockfile
pnpm exec wrangler d1 create dojo-demo-registry
pnpm exec wrangler d1 create dojo-demo-acme
```

Put the two database IDs into `wrangler.demo.jsonc` and merge that change. Then:

```sh
pnpm demo seed --remote
pnpm build
pnpm exec wrangler deploy -c wrangler.demo.jsonc
openssl rand -hex 32 | pnpm exec wrangler secret put BETTER_AUTH_SECRET -c wrangler.demo.jsonc
```

Then set the passcode (see below). The site answers `503` until both secrets are set.

`pnpm demo seed` writes new passwords to `.env.demo-passwords`. Git ignores it. Share them privately. Running it again replaces both passwords and signs everyone out.

## Passcode

`DEMO_GATE` asks every visitor for one shared passcode before anything loads. A browser that enters it is let in for 7 days. Use a long random passcode and share it privately.

Set or change it with:

```sh
pnpm exec wrangler secret put DEMO_PASSCODE -c wrangler.demo.jsonc
```

Changing it asks everyone for the new one at once.

## One-click sign-in

`DEMO_LOGIN` adds a **Try demo** button that signs anyone in as the student or the faculty member, without a password. Visitors share those two accounts. Only people who entered the passcode can reach it.

## Check the live site

1. `https://dojo.easelabs.in` asks for the passcode, then loads. `http://` redirects to it.
2. Sign in as the student. Run a sample and run with typed input.
3. Submit **Reverse a line**. It is graded.
4. Sign in as faculty. Share the marks. The student sees them.
5. Many quick wrong passwords start to get `429`. The limit is not exact.

Steps 2 and 3 also show that the Worker reaches a newly created database.

## Reset

The demo wipes itself every hour, which also signs everyone out. To wipe it now:

```sh
pnpm demo reset --remote
```

This deletes all demo work, signs everyone out and reopens the deadlines. Accounts and passwords stay.

## Change tables later

1. Edit `db/college.sql` and add the next numbered file in `db/migrations/college/`. A test fails if they differ.
2. Add new tables to `db/demo-reset.sql`. A test fails if one is missing.
3. Before applying, note the restore point: `pnpm exec wrangler d1 time-travel info dojo-demo-acme -c wrangler.demo.jsonc`.
4. Apply, then deploy: `pnpm exec wrangler d1 migrations apply ACME --remote -c wrangler.demo.jsonc`.

Keep changes additive so the old Worker still works between the two steps. A migration that rebuilds a table needs its own review.

## Roll back

- Code: `pnpm exec wrangler rollback -c wrangler.demo.jsonc`. This does not change the database.
- Data: `pnpm exec wrangler d1 time-travel restore dojo-demo-acme --bookmark=<restore point> -c wrangler.demo.jsonc`. Writes made after that point are lost.
- Take the demo offline: delete the custom domain and the Worker in the Cloudflare dashboard. Delete the certificate under **SSL/TLS**, **Edge Certificates**.
