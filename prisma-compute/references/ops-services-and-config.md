# ops-services-and-config

Inspect and operate what a deploy created: services, versions, logs, builds, domains, environment variables, databases, and buckets.

## Priority

HIGH

## Why It Matters

Operations commands target explicitly: the service is a positional argument, the project comes from `--project` or the directory link, and the branch defaults to production. An agent that relies on the old `app` commands, on `PRISMA_SERVICE_ID`, or on the current Git branch reads or changes the wrong thing.

Every example below accepts `--project <id-or-name>` and `--json`. Without `--branch`, commands act on the production branch.

## Services

A service is one HTTP app on a branch. Every deploy creates an immutable version; one version serves traffic at a time.

```bash
npx prisma service list --json
npx prisma service list --branch feat-search --json
npx prisma service show api --json
npx prisma service open api
```

`service show` returns the live version and the service URL. `service create` exists but is rarely needed; deploys create services.

## Logs

```bash
npx prisma service logs api --tail 200
npx prisma service logs api --follow
npx prisma service logs api --branch feat-search
npx prisma service logs api --version-id cpv_123 --from-start
```

Logs default to the live version. Use `--version-id` for a failed or stopped version. `SERVICE.LOGS_FAILED` carries the API status; `SERVICE.LOGS_INCOMPLETE` means the page ended early, so rerun. Build output is not here; see Builds.

## Builds

A build is one run that built and deployed the app: a Prisma Builds build of a push, a GitHub Actions run of the deploy workflow, or a `prisma deploy` from a machine.

```bash
npx prisma build list --json
npx prisma build list --state failed --limit 5
npx prisma build logs --errors
npx prisma build logs bld_123 --tail 200
```

`build logs` reads only GitHub Actions runs. A Prisma Builds build's log is in the Console, and a `prisma deploy` printed its log in the terminal that ran it (and the `--report` file).

## Versions, Promote, Rollback

```bash
npx prisma service version list api --json
npx prisma service version show cpv_123 --json
npx prisma service version promote cpv_123
npx prisma service version rollback api --to cpv_122 --confirm cpv_122
npx prisma service version stop cpv_123
npx prisma service version start cpv_123
npx prisma service version delete cpv_123 --confirm cpv_123
```

- `promote` takes a version from a preview branch to production by rebuilding it with production env vars.
- `rollback` puts production back on an existing version without a rebuild. Without `--to` it picks the version before the live one (`SERVICE.NO_PREVIOUS_VERSION` or `SERVICE.LIVE_VERSION_UNKNOWN` when it cannot), and it asks for consent with the target version id. In a non-interactive run, list versions first and pass `--to <id> --confirm <id>`.
- A later production deploy creates a new version and makes it live, so fix the code before the next deploy after a rollback.

## Custom Domains

Domains attach to a service's production branch only, CNAME-based, up to three per service.

```bash
npx prisma service domain add shop.example.com --service web
npx prisma service domain wait shop.example.com --service web --timeout 15m
npx prisma service domain show shop.example.com --service web --json
npx prisma service domain retry shop.example.com --service web
npx prisma service domain delete shop.example.com --service web --confirm shop.example.com
```

`add` verifies DNS first. If the CNAME is not visible yet, it fails with the record to create (pointing at `switchboard.<region>.prisma.build`); create it and run `add` again. `wait --timeout 0` does one status check. States: `pending_dns`, `provisioning_tls`, `active`, `failed`.

## Environment Variables

A branch receives one variable group: production receives `production`, a preview receives the custom group whose rule matches its Git name, else `preview`. Groups do not inherit from each other. A service's own variables win over its group's.

```bash
npx prisma project variable list --json
npx prisma project variable list --branch feat-search --json        # what one branch receives, and from where
npx prisma project variable add STRIPE_KEY --group production       # value read from the shell environment
npx prisma project variable add --file .env.preview --group preview
npx prisma project variable update STRIPE_KEY --group production
npx prisma project variable delete STRIPE_KEY --group preview --confirm STRIPE_KEY
npx prisma project variable group create staging --equals staging
```

- Every write names its group with `--group`. `add` fails when the key exists in that group; use `update`.
- Values are write-only. `list` shows keys and where they come from, never values, and nothing pulls them back into a `.env`.
- Values resolve at deploy time. A change applies on the next deploy (or `promote`).
- Keys match `[A-Z_][A-Z0-9_]*`; values are non-empty, up to 8 KB.
- Passing only `KEY` reads the value from the current environment and keeps it out of shell history.
- `COMPOSER_*` variables belong to the deploy. Do not edit them. Since Composer 0.45.0, the variables Composer sets (such as `DATABASE_URL` for a declared database) are stored on each service and win over a group value of the same name.
- `project env add|update|list|delete` (`--role production|preview`, `--branch <name>`) still works and warns `PROJECT.ENV_SOON_DEPRECATED`. Its `--branch` writes branch overrides (warning `PROJECT.ENV_OVERRIDE_SOON_DEPRECATED`), which win over the group's value until Prisma Cloud removes them; do not add new ones. `project variable list --branch` marks existing ones `Override`. A workspace without variable groups gets `VARIABLE.GROUPS_NOT_ENABLED` from `project variable`; use `project env` there.

## Databases and Buckets

A Composer app gets its databases and buckets from its module. A service deployed without Composer reads its database from an env var such as `DATABASE_URL`. These commands inspect databases and buckets or create standalone ones.

```bash
npx prisma postgres list --json
npx prisma postgres list --branch feat-search --json
npx prisma postgres show db_123 --json
npx prisma postgres usage db_123 --json
npx prisma postgres connection create db_123 --name ci
npx prisma postgres connection rotate conn_123 --confirm conn_123
npx prisma postgres backup list db_123 --json
npx prisma bucket list --json
npx prisma bucket key create bkt_123 --role read
```

`postgres create`, `postgres connection create`, `postgres connection rotate`, `postgres pitr restore`, and `bucket key create` print credentials exactly once. With `--json`, the Postgres commands return `connectionString` (pooled, for the app) and, when the database has a separate one, `directConnectionString` (for `pg_dump` and other tools that need their own session); the database's branch is `database.branch.id` and `.name`. Store them in the intended secret store immediately and never echo them back. Deleting a database, restoring a backup, or deleting a bucket destroys data; do it only when the user asks, with the exact id as `--confirm`.

To recover data, prefer point-in-time recovery: every plan, Free included, can restore a database as it was at a chosen time (up to about 10 minutes ago; 12 hours back on Free, 24 hours on Starter, 7 days on Pro, 30 days on Business) into a new database, leaving the original untouched. `postgres backup restore` overwrites in place, and an empty `backup list` does not mean the data is gone. `npx prisma postgres pitr show <database> --json` gives the restorable window (`pointInTimeRecovery.window.oldest` and `.newest`), and `npx prisma postgres pitr restore <database> --to 2026-11-30T12:00:00Z --name <new-name>` restores into a new database in the same project, branch and region. `--to` needs a time zone. The Console's **Point in time** page and `POST /v1/databases` with a `pitr` source do the same; see [Point-in-time recovery](https://www.prisma.io/docs/postgres/database/point-in-time-recovery).

## Branches

```bash
npx prisma branch list --json | jq -r '.result.items[] | "\(.role)\t\(.name)"'
```

Each item is `{id, name, role}`, with the variable group it receives as `variableGroup`; there is no creation time. To find the most recently deployed preview, read `build list --json` (`.result.items[]` has `branch.name` and `createdAt`, newest first). `branch` only lists. Branches are created by a deploy with `--environment`, a pushed Git branch, or `service create --branch`, and removed by deleting the Git branch of a connected repository or by the control API's `destroy`.

## Workspaces

```bash
npx prisma auth whoami --json
npx prisma auth workspace list --json
npx prisma auth workspace use <workspace-id>
npx prisma auth workspace logout <workspace-id>
```

`auth login` adds a session per workspace; `workspace use` switches. While `PRISMA_SERVICE_TOKEN` is set it overrides every stored session. `auth logout` ends all sessions.

## Bad

```bash
npx prisma service logs
```

Fails with `SERVICE.TARGET_REQUIRED`; there is no picker and no `PRISMA_SERVICE_ID` fallback.

## Good

```bash
npx prisma service logs api --project my-app --branch feat-search --tail 200 --json
```

## References

- [Deployments](https://www.prisma.io/docs/compute/deployments)
- [Environment variables](https://www.prisma.io/docs/compute/environment-variables)
- [Domains](https://www.prisma.io/docs/compute/domains)
- [`service` command](https://www.prisma.io/docs/cli/service)
