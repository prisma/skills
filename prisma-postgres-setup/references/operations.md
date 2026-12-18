# Console and programmatic operations

Read this only for work beyond connecting one application.

## Console and database operations

Use [Prisma Console](https://console.prisma.io) to inspect the selected project and open its database in Studio. Use links returned by the API or UI rather than constructing Console URLs from guessed ID formats.

For usage, backups, connections, or restoration, inspect current Platform CLI help or the [Management API schema](https://api.prisma.io/v1/doc). Resolve resource IDs before acting. Database deletion, restoration, and credential revocation are separate actions requiring the user's authorization; they are not routine setup steps.

## Recovering data

Every plan, Free included, has point-in-time recovery: restore a database as it was at a chosen time, up to about 10 minutes ago, reaching back 12 hours on Free, 24 hours on Starter, 7 days on Pro and 30 days on Business. It always creates a new database and leaves the original untouched, so it is the first choice after deleted rows or a bad migration.

- Read the restorable window with `prisma postgres pitr show <database>` (Prisma 8 CLI, `prisma` 8.0.0-rc.45 or later; in a Prisma 6 or 7 project run it as `npx @prisma/cli@latest postgres pitr ...`) or `GET /v1/databases/{databaseId}/backups/pitr`. The window opens after the database's first backup completes.
- Restore with `prisma postgres pitr restore <database> --to <ISO time with zone> --name <new-name>`, with `POST /v1/databases` (a `projectId`, a new `name` and `source: { type: "pitr", databaseId, targetTime }`), or from the database's **Point in time** page in Console. Then point the application at the new database's connection string.
- Daily backups (`backup list` / `backup restore`) come with paid plans and overwrite the database in place. An empty backup list does not mean the data cannot be recovered; check the point-in-time window first.

See [Point-in-time recovery](https://www.prisma.io/docs/postgres/database/point-in-time-recovery).

## Management API SDK

Use `@prisma/management-api-sdk` for a typed API integration. Its installed types define current routes and request/response shapes independently of ORM versions.

- `createManagementApiClient({ token })` uses an existing token. Check HTTP errors before reading response data and follow pagination on collection routes.
- `createManagementApiSdk(...)` supports OAuth and token refresh. Implement persistent, protected token storage; do not copy a no-op storage example into an application.
- In the OAuth flow, persist and validate state and the verifier, handle the callback, and store refreshed tokens securely.
- Service-token and connection creation can return credentials once. Save them to the intended secret store without logging the response. Listing token metadata does not recover the original value.

For exact interfaces and a complete integration, use the [SDK documentation](https://www.prisma.io/docs/rest-api/sdk) and installed package types. Keep ORM schema and migration work in the version-matched ORM skill.
