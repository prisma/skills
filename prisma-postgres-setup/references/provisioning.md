# Standalone provisioning

First reuse an existing connection or resource. For v0 or Vercel Marketplace, use the [native integration flow](vercel-marketplace.md) instead.

## Persistent databases

Choose an available authenticated surface: Prisma Console, the Prisma Platform CLI, a connected Prisma MCP server, or the Management API. Reuse existing authentication; do not ask the user to paste tokens into chat.

- **Console:** select the intended workspace and project at [Prisma Console](https://console.prisma.io), then obtain the database's connection details.
- **Platform CLI:** inspect the current command help before mutation. The Platform commands ship in the Prisma 8 CLI (`prisma` 8, also published as `@prisma/cli`); the `postgres` group of a Prisma 7 `prisma` binary only links an existing database. Start with `npx -y @prisma/cli@latest postgres --help`; discover list, create, and connection commands from that version.
- **MCP:** discover available tools and their input schemas. Confirm the workspace and resource context before invoking a provisioning tool. Missing tools or authentication are blockers, not permission to switch accounts.
- **Management API:** use the [current schema](https://api.prisma.io/v1/doc) at `https://api.prisma.io/v1`, or installed SDK types, for exact endpoints and payloads. Do not copy an older project/database response shape blindly.

List available regions and select one consistent with the user's location requirements and application. Resolve the intended workspace, project, and, where required, branch before creating a database. Follow pagination when listing resources. If creation is asynchronous, poll the returned resource until ready with a bounded wait; report a timeout without creating a replacement. Before retrying an ambiguous creation request, check whether it succeeded to avoid duplicates.

Store returned connection credentials immediately in the intended secret environment. Some credentials are shown only once. Select the direct or pooled endpoint appropriate to the chosen driver and runtime; inspect the returned connection details instead of assuming every endpoint is interchangeable.

## Authentication and errors

For server-to-server API access, use a workspace service token from the user's secret environment. If one is needed, direct the user to Workspace Settings → Service Tokens in Console and have them store it locally or in their secret manager. Use the bearer token without logging it. For an integration acting on behalf of users, use OAuth instead; see [operations](operations.md).

| Failure                              | Response                                                                                 |
| ------------------------------------ | ---------------------------------------------------------------------------------------- |
| Authentication or permission denied  | Explain which authentication or access is missing.                                       |
| Resource not found                   | Verify the resource ID and workspace; do not create a replacement automatically.         |
| Invalid request                      | Check the current schema and selected region.                                            |
| Rate limit or transient read failure | Retry with bounded backoff, honoring retry guidance.                                     |
| Quota exhausted                      | Report the limit and available options.                                                  |

## Temporary databases with create-db

Use `create-db` when the user needs a working database now and has no connection or Prisma account. The database is deleted automatically at the UTC deletion time printed in the output unless it is claimed, and `--ttl` can only make that time sooner. Claim it through the returned claim URL **before that time** to keep it; claiming requires a Prisma account. See the [documented lifecycle](https://www.prisma.io/docs/postgres/npx-create-db#claiming-your-database).

Run it once and capture the output privately, because it holds the password:

```bash
npx create-db@latest --json
```

Save the connection strings where the app reads them, and show the user `userMessage`. When your task is done, follow `finalStep`. If it has a question for the user, ask it in your final reply and do what it says on a yes. Older versions have no `finalStep`: then give the user the claim URL and the exact UTC deletion time.

The command waits until the direct connection string answers, for 30 seconds at most. `ready` covers `connectionString` and `pooledReady` covers `pooledConnectionString`. If one is `false`, the database exists: retry that connection string for up to 30 seconds, and don't create another database. While only `pooledReady` is `false`, you can use the direct one.

Inspect the current commands when selecting a region or a non-default lifetime:

```bash
npx create-db@latest create --help
npx create-db@latest regions --help
npx create-db@latest status --help
```

Choose a supported region and lifetime. Store the connection strings and claim URL privately, outside source code and shared logs. `--env <file>` writes them for you: `DATABASE_URL`, `DATABASE_URL_POOLED`, `CLAIM_URL` and `DATABASE_EXPIRES_AT` (the UTC deletion time). Avoid flags that print credentials into shared output.

The command returns two connection strings:

| Connection string | Use it for                           | `--env` key           | `--json` field           |
| ----------------- | ------------------------------------ | --------------------- | ------------------------ |
| Pooled            | The running app                      | `DATABASE_URL_POOLED` | `pooledConnectionString` |
| Direct            | Migrations, Prisma Studio, `pg_dump` | `DATABASE_URL`        | `connectionString`       |

- The plain output prints the pooled one after `Pooled (use in your app):`. `--quiet` and `--copy` give only the direct one.
- The pooler runs in transaction mode, so work that needs one session, such as `LISTEN`/`NOTIFY`, uses the direct string.
- If the service returns no direct endpoint, `DATABASE_URL` and `connectionString` hold the pooled string. If it returns no pooled string next to the direct one, the pooled field, key and line are absent: use `DATABASE_URL` for the app too. `--env` then leaves a `DATABASE_URL_POOLED` already in the file unchanged and says so on stderr. That value belongs to another database; do not use it.

Give the user the claim URL itself and the exact UTC deletion time: the database is deleted unless they open that URL and claim it. Do not promise persistence until claiming is complete.

After `--env`, check the claim link and the time left again before your final reply, and repeat both to the user:

```bash
npx create-db@latest status
```

It reads `CLAIM_URL` from `.env`; pass `--env <file>` for another file. It never prints `DATABASE_URL`, and `--json` adds `remainingSeconds`. Exit code 0 does not prove the state was checked: with a `status_check_failed` warning, the link and time come from the file. Exit code 1 with `no_claim_url` means there is no env file or no usable `CLAIM_URL` in it: pass the right file, and do not create another database.

For programmatic provisioning, the `create-db` package exposes `create()` and `regions()`. `create()` returns the same two strings as `--json`. Check the installed types, handle success and error results, and store returned connection/claim information without logging it. See the [create-db documentation](https://www.prisma.io/docs/postgres/npx-create-db).
