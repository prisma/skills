# cli-command-map

The Prisma 8 CLI commands an agent uses to deploy and operate a Compute app, with the flags, output, and targeting rules that matter.

## Priority

CRITICAL

## Why It Matters

Agents trained on the earlier Compute CLI reach for `@prisma/cli app deploy` and `database ...`, which no longer exist, and for `deploy module.ts --stage`, which the current CLI rejects. The current CLI also refuses to guess: it needs explicit targets, exact consent tokens for destructive actions, and the Prisma 8 binary.

Verified with `prisma` 8.0.0-rc.43 and `@prisma/cli` 8.0.0-rc.43 (same commands; the `@prisma/cli` binary is named `prisma-cli`). The command list, flags, help and the `--json` output of the commands that need no account were checked again with `prisma` 8.0.0-rc.45; the output of commands that need an account was checked against the CLI's published result schemas.

## Which Binary Runs

| Situation | Run |
|-----------|-----|
| Project with `prisma` 8.x in `devDependencies` | `npx prisma <command>` (or `bunx prisma`, `pnpm exec prisma`) |
| No local `prisma`, or a Prisma 6/7 project | `npx @prisma/cli@latest <command>` |

A Prisma 6 or 7 `prisma` binary has no `auth`, `project`, `service`, `branch`, `build`, `git`, or `deploy` commands. In Prisma 7, `dev` starts a local Prisma Postgres server and `postgres` only links an existing database. `npx prisma --version` prints the version; `npx prisma --version --json` prints it as `result.version`.

## Commands

| Command | Subcommands and flags | Notes |
|---------|-----------------------|-------|
| `auth` | `login`, `logout`, `whoami`, `workspace list`, `workspace use [id-or-name]`, `workspace logout <id-or-name>` | `login` opens a browser. `logout` ends every stored session |
| `project` | `list`, `show [id-or-name]`, `create <name> [--region]`, `link [id-or-name]`, `rename <name>`, `delete <id-or-name>`, `transfer <id-or-name>` | `create` and `link` write `.prisma/local.json` and gitignore it |
| `project variable` | `add [KEY=VALUE\|KEY]`, `update`, `delete <key>`, each with `--group <name>`; `list [--group] [--branch [--service]]`; `group list\|create\|update\|delete`; `--file <dotenv>` for `add`/`update` | Values are write-only. Replaces `project env` |
| `project env` | `add`, `update`, `list`, `delete <key>`; scope with `--role production\|preview` or `--branch <git-name>` | Soon deprecated; runs warn `PROJECT.ENV_SOON_DEPRECATED` (`PROJECT.ENV_OVERRIDE_SOON_DEPRECATED` for `--branch`, which writes branch overrides that are being removed) |
| `postgres` | `list`, `show`, `create <name> [--region] [--branch]`, `usage`, `delete`, `pitr show\|restore`, `backup list\|restore`, `connection list\|create\|rotate\|delete` | Connection URLs print once. `pitr restore <database> --to <time> --name <new>` restores into a new database |
| `bucket` | `list`, `create [--name] [--branch]`, `delete <bucket-id>`, `key list\|create <bucket-id>`, `key delete <bucket-id> <key-id>` | Keys print once |
| `branch` | `list` | No create or delete |
| `build` | `list [--state] [--limit]`, `logs [build] [--tail] [--errors]` | `list` shows Prisma Builds and workflow runs; `logs` reads only GitHub Actions runs |
| `git` | `connect [git-url]`, `disconnect` | `connect` links with Prisma Builds. It needs a browser only while the Prisma GitHub App does not cover the repository |
| `service` | `list`, `create <name> [--region] [--branch]`, `show [service]`, `open [service]`, `logs [service]`, `delete [service]` | `--project`, `--branch` on each. A service is an id, a name, or an address such as `@shop.api` or `@pr-42:shop.api` |
| `service version` | `list <service>`, `show <id>`, `promote <id>`, `rollback <service> [--to <id>]`, `start <id>`, `stop <id>`, `delete <id>` | Version ids look like `cpv_...` |
| `service domain` | `add`, `show`, `wait [--timeout]`, `retry`, `delete`, each `<hostname> --service <service>` | Production branch only |
| `deploy` | `--entry <path>`, `--name`, `--environment <name>`, `--report <path>`, `--build-id <id>` | No Composer config: deploys one service and runs install and build. Composer app: deploys the module named by `entry` or `--entry`, and does not run your build script |
| `deploy list` | `--entry`, `--name`, `--environment` | What the last deploy of a Composer app recorded, with platform ids and URLs |
| `emulator list` | | The local emulators `prisma dev` shares across apps |
| `dev` | `--entry <path>`, `--name`, `--environment`, `--fresh`, `--detach` | Composer app only, local, no credentials. `dev url <address>`, `dev stop` |
| `init` | `--skills <agents>`, `--postinstall/--no-postinstall` | Local only; never edits an existing `prisma.config.ts` |
| `skills` | `sync [--disable\|--enable]`, `list` | Copies package-shipped skills |
| `feedback <message>` | `--email <address>` | Anonymous unless `--email` |

`contract`, `db`, `migration`, `orm`, `lsp`, `studio`, and `telemetry` belong to Prisma ORM and the CLI itself; they are outside this skill.

The `service`, `build`, `branch`, `git`, `project env` and `project variable` commands and `deploy` are Preview: they may change in any release, and their help says so. `npx prisma --help --json` lists every command, its flags and its maturity as data. There is no `destroy`, `log`, `app`, `database`, `agent`, or `compute` command. A positional entry (`deploy module.ts`) fails with `CLI.INVALID_ARGUMENTS`, and `--stage` with `CLI.COMMAND_MOVED`.

## Global Flags

Every command accepts these:

- `--json` (same as `--format json`), or `--format human|json|markdown`
- `--interactive` / `--no-interactive`
- `--yes`: accept prompt defaults; it cannot grant consent
- `--confirm <token>`: grant one consent prompt; repeat for several
- `--config <path>`: read another config file instead of `./prisma.config.ts`
- `--log-level error|warn|info|verbose`, `-v`, `-q`, `--color/--no-color`

Without `--json`, a piped command prints tab-separated data lines to stdout, not JSON, so pass `--json` whenever a script or agent reads the output. When `CI` is set (and not `false`), prompts are off.

## JSON Output

Most commands print exactly one JSON object, the envelope:

```json
{"formatVersion":1,"ok":false,"commandId":"","exitCode":2,"error":{"code":"CLI.UNKNOWN_COMMAND","severity":"error","summary":"No command registered for `app`","nextActions":[{"kind":"run-command","label":"List every command","command":"prisma --help"}]},"diagnostics":[],"nextActions":[]}
```

Read JSON from stdout only: notices (telemetry, out-of-date skills) go to stderr, so do not pipe `2>&1` into `jq`. On success, `ok` is `true` and `result` holds the data; read it with `jq '.result'`. A platform list's `result` (`project list`, `branch list`, `service list` and the like) is `{context, items, count}`: `items` holds the resources, `context` the project (and branch) they belong to. Related resources are objects such as `branch: {id, name}`. Warnings are in `diagnostics`. On failure, branch on `error.code`; codes are a stable contract and messages are not.

Commands whose entry in `npx prisma --help --json` has `streams: true` print a stream instead (today `deploy`, `dev`, `auth login`, and `git connect`): one JSON object per line, starting with `{"kind":"start",...}` and ending with `{"kind":"result","envelope":{...}}`. Read the last line: `tail -n 1 | jq '.envelope.result'`. `service logs` streams the same way.

Releases before 8.0.0-rc.45 wrapped every command's envelope as `{"kind":"result","envelope":...}` and named lists differently (`branches[]`, `database.branchId`). Filters such as `.envelope.result.branches` return nothing on current releases; rewrite them against `.result.items`.

Example: `npx prisma branch list --json | jq -r '.result.items[] | select(.role == "preview") | .name'`. Branch items are `{id, name, role}` (`role` is `production` or `preview`) and carry no creation time; `build list` items have `createdAt` and `branch.name`.

Codes you will meet:

| Code | Meaning |
|------|---------|
| `CLI.UNKNOWN_COMMAND` | The command does not exist in this CLI version |
| `CLI.INVALID_ARGUMENTS` | Unknown flag or bad argument |
| `CLI.COMMAND_MOVED` | A renamed command or flag, such as `--stage`; `nextActions` names the replacement |
| `CLI.CONSENT_REQUIRED` | A destructive action needs `--confirm <token>` |
| `CLI.INTERACTION_REQUIRED` | The command needs an interactive terminal (`git connect`, `auth login`) |
| `CLI.CREDENTIALS_REQUIRED` | No stored session and no `PRISMA_SERVICE_TOKEN` |
| `PROJECT.SETUP_REQUIRED` | No `--project` and no `.prisma/local.json` link |
| `SERVICE.TARGET_REQUIRED` | The service argument is missing |
| `SERVICE.NO_PREVIOUS_VERSION` | `rollback` without `--to` found nothing to roll back to |
| `CLI.CONFIG_UNREADABLE` | `prisma.config.ts` failed to evaluate (often an `effect` version conflict) |
| `DEPLOY.SERVICE_INSTALL_FAILED`, `DEPLOY.SERVICE_BUILD_FAILED` | A deploy without Composer ran the install or build command and it failed; `meta.output` holds the end of its output |
| `DEPLOY.SERVICE_NO_START` | A deploy without Composer found no way to start the service |

The last line of `deploy --json` holds `envelope.result`: `app.name`, `environment`, and `nodes[]`, each with an `address` (such as `my-app.web`) and `entities[]`. Each entity has `kind` (`compute-service`, `postgres-database`, `bucket`, `public-url`; expect others), `id`, and, when public, `url`. A deploy without Composer reports its one service the same way, at `<name>.web`. The `--report` file (version 3) has the same `app`, `environment` and `nodes`, plus `outcome` and, on failure, `failure.code`.

## Targeting

- **Project:** `--project <id-or-name>`, else the `.prisma/local.json` link, else `PROJECT.SETUP_REQUIRED`. Only `project create` and `project link` write the link; `deploy` does not.
- **Branch:** `--branch <git-name>`. Without it, commands target the project's default branch, which is production. The current Git branch is not consulted.
- **Service:** the first positional argument: an id, a name, or an address (`@shop.api` for production, `@pr-42:shop.api` for the environment `pr-42`). There is no `PRISMA_SERVICE_ID` fallback.
- **Version:** version ids are globally unique, so `service version show|promote|start|stop|delete <id>` need no other scope.

Environment variables the CLI reads for the Platform: `PRISMA_SERVICE_TOKEN` (overrides stored sessions; a set-but-empty value is an error), `PRISMA_WORKSPACE_ID` (the workspace for a service token), `PRISMA_REGION` (region for a project the first deploy creates), and `PRISMA_COMPOSER_REPORT_FILE` (same as `--report`). `PRISMA_SKILLS_CHECK=0` silences the out-of-date skills notice. It does not read `PRISMA_PROJECT_ID`, `PRISMA_APP_ID`, or `PRISMA_SERVICE_ID`.

## Consent Tokens

These commands stop at a consent prompt. In a non-interactive run, pass the token with `--confirm`; `--yes` fails with `CLI.CONSENT_REQUIRED`.

| Command | Token |
|---------|-------|
| `project delete <project>` | Project id |
| `project transfer <project>` | Project id |
| `postgres delete <database>` | Database id |
| `postgres backup restore <database> --backup <id>` | Target database id |
| `postgres connection rotate <connection-id>` | Connection id |
| `postgres connection delete <connection-id>` | Connection id |
| `bucket delete <bucket-id>` | Bucket id |
| `bucket key delete <bucket-id> <key-id>` | Key id |
| `project variable delete <key> --group <name>` | Key |
| `project variable group delete <name>` | Group name |
| `project env delete <key>` | Key |
| `service delete <service>` | Service name |
| `service version delete <version-id>` | Version id |
| `service version rollback <service> --to <version-id>` | Target version id |
| `service domain delete <hostname>` | Hostname |

```bash
npx prisma service version rollback api --project my-app --to cpv_123 --confirm cpv_123 --json
```

Run a consent-gated command only when the user asked for that specific action.

## Bad

```bash
bunx @prisma/cli@latest app deploy --prod --yes --env .env
npx prisma service delete api --yes
```

`app deploy` fails with `CLI.UNKNOWN_COMMAND`, and `--yes` cannot answer the consent prompt for `service delete`.

## Good

```bash
npx prisma deploy --environment feat-search --json
npx prisma service delete api --branch feat-search --confirm api --json
```

## References

- [CLI reference](https://www.prisma.io/docs/cli)
- [Global flags](https://www.prisma.io/docs/cli/global-flags)
- [Error reference](https://www.prisma.io/docs/cli/error-reference)
