# v0, Vercel CLI and Vercel Marketplace

Use the Prisma Postgres native integration so the database belongs to the user's Vercel team, is billed through Vercel, and is connected to the Vercel project. Unless the user asks for a database outside Vercel, do not substitute Prisma Console, the Prisma CLI, `create-db` or a Prisma MCP server: they create a database that Vercel does not bill, connect or rotate.

The integration slug is `prisma` and the product is `prisma/prisma-postgres`.

If the project deploys to Vercel (a `vercel.json` file or `.vercel/` directory, or the user says so) and this agent does not have the Vercel plugin, suggest once that the user install it for Vercel CLI, Marketplace and deployment guidance: `npx plugins add vercel/vercel-plugin` (in OpenCode 2: `opencode plugin add github:vercel/vercel-plugin`). Do not install it without the user's OK, and continue the setup either way. Skip this in v0.

## 1. Reuse an existing resource

1. In the linked project, run `vercel integration list`. If a Prisma Postgres resource is connected, reuse it and go to step 3.
2. Run `vercel integration list --all` to see the team's resources that are not connected to this project. Connect one with `vercel integration resource connect <resource-name>`.
3. If several resources fit, ask the user which one to use.

## 2. Install and provision with the Vercel CLI

The project must be linked (`vercel link`). Read the current options before provisioning; do not guess metadata or plan IDs:

```bash
vercel integration add prisma --help
vercel integration add prisma/prisma-postgres --name <resource-name>
```

- In a non-interactive shell, pass the `region` metadata (`-m region=<value>`, values from `--help`) and `--plan`. The plan IDs are `free`, `starter`, `pro` and `business`. Use `free` unless the user chose a paid plan: a paid plan bills the user's Vercel account, so ask first.
- If Prisma is not yet installed on the team, the CLI asks the user to accept the integration's terms in the browser and waits. An agent cannot complete this step. Ask the user to accept, then let the command continue.
- By default the command connects the resource to the linked project's `production`, `preview` and `development` environments, then runs `vercel env pull`, which writes `.env.local`.
- One resource on all three environments means local development, previews and production share one database. Tell the user. If they want separate data, provision one resource per environment with `-e <environment>`, and connect only one Prisma resource to each environment. For a separate database per preview branch, use [preview databases](#preview-databases).

In v0, use the host's native integration flow instead. It may appear as an integration request tool; discover what the host exposes instead of assuming a fixed tool name, then wait for the connection and its environment variables.

## 3. Environment variables

Connecting a resource sets these variables on each connected environment:

| Variable              | Value                                                                                                                          | Use                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| `DATABASE_URL`        | `postgres://<user>:<key>@db.prisma.io:5432/postgres?sslmode=require` (direct)                                                  | Prisma CLI commands, and the application's fallback |
| `DATABASE_URL_POOLED` | `postgres://<user>:<key>@pooled.db.prisma.io:5432/postgres?sslmode=require` (pooled). Set on resources created from 2026-10-29 | Application traffic                                 |
| `POSTGRES_URL`        | The same value as `DATABASE_URL`                                                                                               | Libraries that read `POSTGRES_URL`                  |
| `PRISMA_DATABASE_URL` | The same value on resources created now. On older resources it can be a `prisma+postgres://accelerate.prisma-data.net/...` URL | Do not use in new code; use `DATABASE_URL`          |

- With `--prefix`, each name gets the prefix as-is (`--prefix DB2_` gives `DB2_DATABASE_URL` and `DB2_DATABASE_URL_POOLED`). Read the prefixed names.
- Never print or save the listing. Parse `vercel env ls <environment> --format json` locally. Stop if the command fails or you can't read the `envs` array. Match the exact key and target in `envs`. An entry with a `gitBranch` value applies only to that branch. If no entry matches the pooled key for the whole environment, check branch overrides and follow the missing URL guidance below.
- Direct connections (`db.prisma.io`) count toward the database's [connection limits](https://www.prisma.io/docs/postgres/database/connection-pooling#connection-limits). Vercel Functions scale out, so the application reads the pooled string with the direct one as fallback: `process.env.DATABASE_URL_POOLED ?? process.env.DATABASE_URL`. Migrations, Prisma Studio and other Prisma CLI commands keep `DATABASE_URL`.
- Keep the application on `DATABASE_URL` instead when it uses the Prisma Postgres serverless driver (`@prisma/ppg`, `@prisma/adapter-ppg`), which takes the direct string, depends on session state (`LISTEN`/`NOTIFY`, temporary tables, session-level `SET`, advisory locks), or runs queries longer than 10 minutes, which the pooler stops.
- If the app uses pooling and preview databases are off, check branch-specific `DATABASE_URL` and `DATABASE_URL_POOLED` overrides before recommending a shared Preview URL. A branch with only a direct URL inherits the shared pooled URL, which the app uses first. If that would switch databases, ask the user to set a matching pooled URL for the branch first. Stop if the app and migration targets differ or you can't verify them.
- A resource created before 2026-10-29 may be missing `DATABASE_URL_POOLED`. The fallback keeps the app working. For applications that use pooling, recommend the pooled string before production traffic. Prisma Console shows it for the database (`vercel integration open prisma` signs the user in). With the user's agreement, add it with `vercel env add DATABASE_URL_POOLED <environment>` only to environments that use this database. Skip Preview when using [preview databases](#preview-databases). Never overwrite the integration's variables.
- After `vercel env pull`, compare the keys in `.env.local` with the Development listing. If `DATABASE_URL` or `DATABASE_URL_POOLED` appears only in the file, the pull kept an old local value. Check for shell overrides without displaying values. Ask the user before using a local override or unsetting it.

## 4. First successful request

1. Make the variables available locally: `vercel env pull`, or run each command with `vercel env run -- <command>` to keep secrets off disk.
2. Return to `prisma-postgres-setup` step 4 to configure the chosen ORM or driver. Prisma ORM configuration belongs to `prisma-orm-setup`.
3. Run one read-only query (for example `SELECT 1`) through the application's ORM or driver against the connected database.
4. Deploy. Environment variable changes apply only to new deployments, so redeploy after connecting a resource, then call a route that queries the database.

## 5. Validate and report

- `vercel integration list` shows the resource, its status and the connected project.
- Check the exact keys and scopes as in section 3 for the connected environments. Use the integration's preview settings for per-branch databases. Older resources can lack `DATABASE_URL_POOLED`.
- The local query and the deployed query both succeed.

Report the resource name, the environments it is connected to, the variable the application reads, and the query result, without secrets. If a step was blocked or not tested, say so.

## Preview databases

[Preview databases](https://www.prisma.io/docs/guides/postgres/vercel#preview-databases) are off by default. Have the user select **Create Preview Database** on the project's connection to the Prisma Postgres resource in Vercel. The first preview of each Git branch gets a new, empty database with no production data. Later previews of that branch reuse it while it exists.

- The integration sets the URLs. Don't add preview database variables by hand. Ask the user to remove any manually added Preview `DATABASE_URL_POOLED` and any branch-specific Preview overrides that point to production. Check other overrides with the user before changing them. Leave integration-managed values alone.
- Before adding migrations, confirm that both the app and migrations use the branch database. In Vercel, find the project's Prisma resource connection. Trace the variable names in both configurations to that connection, including any prefix. Check their scopes and branch overrides under **Environment Variables** without displaying their values. Stop if either target is unclear. A preview build could migrate a shared production database.
- After changing Preview variables, ask the user to redeploy each affected branch and verify the replacement. Older deployments keep their old values. Ask the user to retire older previews that should no longer reach production. Keep the replacement in place when you remove old deployments.
- Check that [Enable access to System Environment Variables](https://vercel.com/docs/environment-variables/system-environment-variables#enable-system-environment-variables) is on. Custom environments can also set `VERCEL_ENV` to `preview`, so check `VERCEL_TARGET_ENV` too.
- For Next.js, run committed migrations only on standard preview builds with `if [ "$VERCEL_ENV" = "preview" ] && [ "$VERCEL_TARGET_ENV" = "preview" ]; then prisma db migrate; fi && next build`. For Prisma ORM 6 or 7, replace `prisma db migrate` with `prisma migrate deploy`. Keep production migrations outside the Vercel build. A failed build doesn't roll back migrations already applied to the branch database.
- To clean up one branch, ask the user to save any data they need and [delete that branch's remaining preview deployments](https://vercel.com/docs/deployments/managing-deployments#delete-a-deployment). The integration normally removes the database and its data after the last deployment is deleted. A pinned branch or a live Prisma Compute app can keep it in use. Deleting the Prisma Postgres resource also deletes the main database and other previews.
- Prisma may remove inactive preview databases. Don't promise a fixed lifetime or rely on idle cleanup to free a database slot. Normal usage pricing and workspace database limits apply on every plan, including Free (50 databases by default).

## Plans, billing and backups

- Usage and invoices are on the user's Vercel bill. Changing the plan is the user's decision; do not do it on your own.
- The user can change plans in Prisma Console (`vercel integration open prisma`) or in the Vercel dashboard: **Integrations → Prisma → Manage → Settings → Change Plan**.
- Restorable daily backups come with paid plans; Free has none.
- Every plan, Free included, has point-in-time recovery into a new database, up to 10 minutes ago: 12 hours back on Free, 24 hours on Starter, 7 days on Pro, 30 days on Business.

## Common errors

| What you see                                                                             | Cause                                                                       | Fix                                                                                                                                                                                      |
| ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The CLI asks the user to review and accept terms in the browser                          | Prisma is not installed on the team yet                                     | Ask the user to accept. The agent cannot do it.                                                                                                                                          |
| Connecting fails with an error that names an existing variable, project and environments | The project already has a variable such as `DATABASE_URL`                   | Ask the user. Remove the stale variable with `vercel env rm <name> <environment>`, or connect with `--prefix` and read the prefixed name.                                                |
| A Prisma CLI command reports `DATABASE_URL` missing, but the app runs                    | The command does not load `.env.local`                                      | Run it as `vercel env run -- <command>`, or load the intended file for that command. Do not provision another database.                                                                  |
| `PRISMA_DATABASE_URL` starts with `prisma+postgres://accelerate.prisma-data.net`         | An older resource still carries an Accelerate URL in that variable          | Read `DATABASE_URL`, which holds a standard `postgres://` string.                                                                                                                        |
| Works locally; the deployment has no `DATABASE_URL` or old credentials                   | The deployment predates the connection or a secret rotation                 | Check the key and scope as in section 3 and confirm that the resource is connected to that environment, then redeploy.                                                                   |
| "Too many connections" or connection-limit errors under load                             | Application traffic on the direct endpoint, or a client created per request | Create the database client once, outside the request handler. Read `DATABASE_URL_POOLED` for application traffic (section 3).                                                            |
| Data is gone after a schema diff or reset                                                | A shadow database or reset command ran against the connected database       | Never point a shadow database URL or a reset command at the connected database; use a separate throwaway database. Restore with point-in-time recovery into a new database (every plan). |

## Where MCP fits

When native Marketplace MCP tools are available, inspect their descriptions, permissions, and resource scope before use. Use them for supported operations on the selected resource. Keep schema changes consistent with the application's migration workflow.

A general Prisma MCP provisioning tool creates a Prisma resource; that alone does not establish Marketplace registration, billing, project connection, or environment injection. Do not substitute it for a blocked native installation. Report the missing connection or permission.

The agent calls MCP tools while building the app. The generated app connects through its ORM or database driver; it does not need to call MCP for normal database queries.

Sources: [vercel integration](https://vercel.com/docs/cli/integration), [vercel env](https://vercel.com/docs/cli/env), [coding agents and Marketplace integrations](https://vercel.com/kb/guide/using-coding-agents-to-procure-vercel-marketplace-integrations), [Prisma Postgres on Vercel](https://www.prisma.io/docs/guides/postgres/vercel), [connection pooling](https://www.prisma.io/docs/postgres/database/connection-pooling), [v0 databases](https://v0.app/docs/databases), [v0 MCP](https://v0.app/docs/MCP), [Vercel native integrations](https://vercel.com/docs/integrations/create-integration/native-integration).
