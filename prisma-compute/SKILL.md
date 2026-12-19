---
name: prisma-compute
description: Deploy and operate apps on Prisma Compute with the Prisma 8 CLI. Use whenever the user mentions Prisma Compute, deploying or hosting an app on Prisma ("deploy my app", "put it online"), `prisma deploy`, the `service` section of `prisma.config.ts`, `prisma dev`, Prisma Composer apps (`module.ts`, `compute()`, `config()`, the `deploy` or `composer` section of `prisma.config.ts`), preview environments, deploy on push (Prisma Builds, `prisma git connect`, `prisma/cloud-deploy-action`), `prisma build list`, `prisma service` logs, versions, rollback, or custom domains, `project variable` or `project env`, `PRISMA_SERVICE_TOKEN`, regions, 504s, sleeping instances, or `waitUntil`; also when a project still uses the removed `@prisma/cli app deploy`, `prisma.compute.ts`, `defineComputeConfig`, or `compute:deploy` surface, or the old `prisma deploy module.ts --stage` form.
license: MIT
metadata:
  author: prisma
  version: "3.1.1"
---

# Prisma Compute

Deploy TypeScript apps to Prisma Compute and operate them afterwards with the Prisma 8 CLI, `prisma`. `npx prisma deploy` in a repository with no Composer configuration deploys it as one service, with the repository's own install, build and start scripts. A Prisma Composer app is for an app with several services, or with databases and buckets declared in code. Its configuration is the `deploy` section of `prisma.config.ts`; the section's older name, `composer`, still works.

Commands, flags and `--json` output checked against `prisma` 8.0.0-rc.45 (npm `latest`, with `@prisma/composer` and `@prisma/composer-prisma-cloud` 0.45.0) and `prisma/cloud-deploy-action` v1.13.1; output of commands that need an account was checked against the CLI's published result schemas. Deploys were last run with `prisma` 8.0.0-rc.43 and Composer 0.43.0. Deploying without a Composer configuration needs `prisma` 8.0.0-rc.37 or later. The Composer material in the references was first verified against `prisma` 8.0.0-rc.21 to rc.23 and Composer 0.28.0 to 0.30.0. The CLI moves fast: run `npx prisma <group> --help` before using a flag this skill does not show.

## Version-Matched Skills

The installed packages ship their own agent skills, matched to the installed version:

- `prisma-platform-core-concepts`, inside `prisma`: projects, branches, services, versions, env vars, deploy on push.
- `prisma-composer-core-concepts`, inside `@prisma/composer`: declaring services, modules, databases, and builds; `dev`, `deploy`, and teardown.

`npx prisma skills sync` copies them into the agent skill directories (`.claude/skills`, `.cursor/skills`, `.agents/skills`, `.devin/skills`), and `npx prisma skills list` shows what is installed. `npx prisma init` does the same and adds a `postinstall` hook that keeps them current. When those skills are installed, use them for API details. This skill covers the deploy and operations workflow and its pitfalls.

## Removed Surface

The Compute CLI from before Composer is gone. Its commands fail with `CLI.UNKNOWN_COMMAND` (removed flags with `CLI.INVALID_ARGUMENTS` or `CLI.COMMAND_MOVED`), its config files are not read, and its environment variables are ignored:

| Removed | Use instead |
|---------|-------------|
| `@prisma/cli app deploy`, `app build`, `app run` | `npx prisma deploy`: without a Composer configuration it installs, builds and starts the app itself. A Composer app runs its build script first, and `npx prisma dev` runs it locally |
| `prisma.compute.ts`, `prisma.compute.json`, `defineComputeConfig` | Nothing for one service (an optional `service` section in `prisma.config.ts`); `module.ts` and a `service.ts` per server for a Composer app |
| `init` writing a compute config | `npx prisma init` now writes a `prisma.config.ts` with only a `skills` section, adds `prisma` as a dev dependency, and syncs skills |
| `compute:deploy` script | `npx prisma deploy`, or the `deploy` script current `create-prisma` generates |
| `app deploy --branch <name>` | `npx prisma deploy --environment <name>` |
| `app deploy --prod`, `--no-promote`, `app promote` | No `--environment` deploys production; `service version promote <version-id>` |
| `prisma deploy module.ts`, `prisma dev module.ts` (positional entry) | `entry: "./module.ts"` in the `deploy` section, or `--entry module.ts`. A positional entry fails with `CLI.INVALID_ARGUMENTS` |
| `prisma deploy --stage <name>` | `--environment <name>`. `--stage` fails with `CLI.COMMAND_MOVED` |
| `app show`, `app open`, `app list-deploys`, `app show-deploy` | `service show <service>`, `service open <service>`, `service version list <service>`, `service version show <version-id>` |
| `app logs` | `service logs <service>` |
| `app rollback --to <id> --yes` | `service version rollback <service> --to <id> --confirm <id>` |
| `app domain ...` | `service domain ... --service <service>` |
| `app remove` | Remove the `provision()` from `module.ts` and deploy, or `service delete <service> --confirm <service>` |
| `database ...` | `postgres ...` |
| `project env remove` | `project variable delete <key> --group <name> --confirm <key>` (`project env delete` still works and is soon deprecated) |
| `auth logout --workspace <id>` | `auth workspace logout <id>` |
| `agent install`, `agent update`, `agent status` | `npx skills add prisma/skills --skill prisma-compute`; `npx prisma skills sync` for package skills |
| `PRISMA_PROJECT_ID`, `PRISMA_APP_ID`, `PRISMA_SERVICE_ID` | `--project <id-or-name>`, the service as a positional argument, and `.prisma/local.json` from `project link` |
| `/v1/apps` REST endpoints | `/v1/services` (the `/v1/apps` paths are deprecated) |

A repository with `prisma.compute.ts` or a `compute:deploy` script was set up for the removed flow. Delete those and deploy with `npx prisma deploy`, or port it to Composer ([`app-composer-setup.md`](references/app-composer-setup.md)) when it has several services, instead of running the old commands.

## When to Apply

- Deploying a new or existing app to Prisma Compute, with or without a Composer configuration
- Connecting a GitHub repository so every push deploys (Prisma Builds)
- Finishing a setup pull request the Console opened for a repository
- Porting a project that uses `prisma.compute.ts`, `compute:deploy`, or `@prisma/cli app deploy`
- Setting up preview environments, deploy on push, or CI deploys
- Reading service logs or builds, listing versions, promoting, or rolling back
- Managing env vars, custom domains, Prisma Postgres databases, or buckets in a Compute project
- Debugging a failed deploy, an unreachable service, a `504`, or work that stops when an instance sleeps

## Rule Categories by Priority

| Priority | Category | Impact | Prefix |
|----------|----------|--------|--------|
| 1 | CLI surface | CRITICAL | `cli-` |
| 2 | App declaration | CRITICAL | `app-` |
| 3 | Runtime | CRITICAL | `runtime-` |
| 4 | Deploy | HIGH | `deploy-` |
| 5 | Operations | HIGH | `ops-` |
| 6 | Debugging | HIGH | `debug-` |
| 7 | Automation | MEDIUM | `automation-` |

## Quick Reference

### 1. CLI surface (CRITICAL)

- `cli-prisma-8-binary` - Platform and deploy commands exist only in the Prisma 8 CLI. In a Prisma 6 or 7 project, `npx prisma` runs that version's ORM CLI, which has no `auth`, `project`, `service`, or `deploy`; Prisma 7's `dev` starts a local database instead. Check `npx prisma --version`; outside a Prisma 8 project use `npx @prisma/cli@latest <command>`.
- `cli-help-first` - Command groups are `auth`, `project` (with `project variable` and the older `project env`), `postgres` (with `postgres pitr`), `bucket`, `branch`, `build`, `git`, and `service` (with `service version` and `service domain`), plus `deploy` (with `deploy list`), `dev`, `emulator`, `init`, `skills`, and `feedback`. Read `--help` before using a flag; `service`, `build`, `branch`, `git`, `project env`, `project variable` and `deploy` are Preview and may change in any release.
- `cli-json` - Pass `--json`, and `--no-interactive` in scripts. Most commands print one envelope: read `.result` (platform lists such as `branch list` are `{context, items, count}`), and on failure branch on `.error.code` (`NAMESPACE.SUBCODE`) and follow `nextActions`; do not parse messages. Commands marked `streams: true` in `prisma --help --json` (today `deploy`, `dev`, `auth login`, `git connect`) and `service logs` print JSON lines ending with `{"kind":"result","envelope":...}`. Filters written for releases before 8.0.0-rc.45 (`.envelope.result...`, `.branches[]`) need rewriting. See [`cli-command-map.md`](references/cli-command-map.md).
- `cli-explicit-targets` - Name the service as the first argument, the project with `--project` (or link the directory), and a preview with `--branch`. Without `--branch` a command targets the production branch; the CLI does not read the current Git branch.
- `cli-consent-tokens` - Destructive commands need `--confirm <token>` with an exact id, name, or hostname. `--yes` cannot grant consent. Run them only when the user asked for that action.

### 2. App declaration (CRITICAL)

- `app-single-service` - A repository with no `deploy` or `composer` section in `prisma.config.ts` (or no `prisma.config.ts`) deploys as one service: one program that answers HTTP requests, or one folder of static files. Install comes from the lockfile, build is the `build` script, and start is the `start` script (unless it runs a dev server), else a server file or static site the build wrote, else an entry file such as `index.ts`. The server listens on `PORT`. An optional `service` section in `prisma.config.ts` sets `install`, `build`, `start`, `static`, or `port`. See [`deploy-existing-app.md`](references/deploy-existing-app.md).
- `app-composer-optional` - Use Composer only when the app needs it: several services, databases and buckets declared in code, previews that get their own new databases, or migrations applied on deploy. Services that are ordinary programs reading `process.env` can be listed in a `deploy: config(name, { api: service({ dir, install, build, start }) })` section, and the deploy builds each one. Services written against Composer's API need `module.ts` (an `appRoot()`), a `service.ts` per server (`compute({ name, deps, build })`), and a `deploy` section with `entry`, `prismaCloud()`, `nodeBuild()` (plus `nextjsBuild()` for Next.js), and `state: prismaState()`. See [`app-composer-setup.md`](references/app-composer-setup.md).
- `app-build-adapter` - Composer only: `node({ module: import.meta.url, entry })` for one self-contained bundle, `node({ module, dir, entry })` for a built directory, `nextjs({ module, appDir })` for Next.js standalone. Add `dependencies: "external"` to `node()` when the build leaves packages as imports. See [`app-framework-builds.md`](references/app-framework-builds.md).
- `app-region` - The first deploy creates the project and needs a region: `PRISMA_REGION`, or `prismaCloud({ region: "eu-central-1" })` in a Composer app with an `entry`. The region cannot change later.
- `app-databases` - Without Composer, the service reads its database from an env var such as `DATABASE_URL`, set with `project variable add DATABASE_URL --group production` (and `--group preview`). In Composer, `rawPostgres()` (package root) delivers `{ url }` and `postgres(contract)` from `@prisma/composer-prisma-cloud/orm` adds a typed client and applies committed migrations on deploy; read both through `service.load()`.
- `app-names` - One service deploys under `--name`, else `name` in `package.json`, else the folder name. In Composer, provision ids and service names allow `[A-Za-z0-9]` only, the platform rejects ids shorter than three characters, and the root module name becomes the project name.

### 3. Runtime (CRITICAL)

- `runtime-bind-all-interfaces` - Listen on the port in `PORT` (in Composer, `service.port()`, default 3000) and bind `0.0.0.0`. A loopback listener is unreachable.
- `runtime-bun` - Composer services run on Bun. By default (`dependencies: "bundled"`) a Composer deploy ships only the build output, never the project's `node_modules`, so the build must inline every dependency except runtime built-ins. A build that leaves packages as imports (`tsc`, Astro's Node adapter) sets `dependencies: "external"` on `node()`. A deploy without Composer uploads the files and `node_modules` packages the start command loads.
- `runtime-first-byte-60s` - A request that sends no bytes for 60 seconds gets `504 Gateway Time-out` and is cancelled. Respond first, then continue under `waitUntil` or from a queue.
- `runtime-sleep` - Idle instances are snapshotted and resumed. Timers and floating promises can stall. `waitUntil` and `KeepAwakeGuard` from `@prisma/compute` keep an instance awake on a best-effort basis; they do not make work durable.
- `runtime-websockets` - WebSocket servers run on Prisma Compute. Compute closes a connection after 60 seconds without traffic. Send a heartbeat more often than that, for example every 25 seconds. While any WebSocket is open, the instance stays awake and is billed for memory. Redeploys drop connections, so clients must reconnect.

### 4. Deploy (HIGH)

- `deploy-no-config-first` - For an existing app that is one service, run `npx prisma deploy` with no Composer files. Do not scaffold `module.ts` or `service.ts` unless the app needs several services or declared databases and buckets.
- `deploy-build-first` - A deploy without Composer, and the services of a `config()` section given an object, run install and `build` in the deploy. A Composer app with an `entry` (or `config()` given a function) does not run your build script: build, then `npx prisma deploy`.
- `deploy-dev-first` - In a Composer app, `npx prisma dev` runs the whole app locally with no credentials. Without Composer, run the app's own start command with `PORT` set. Verify each local URL before deploying.
- `deploy-production-intent` - A deploy without `--environment`, and a push to the default branch of a connected repository, change production. Get the user's go-ahead first; use `--environment <name>` for previews.
- `deploy-auth` - On a workstation the user runs `npx prisma auth login` (browser). In CI set `PRISMA_SERVICE_TOKEN` and `PRISMA_WORKSPACE_ID`. Check `npx prisma auth whoami --json` (`.result.authenticated`, `.result.workspace`) before deploying.
- `deploy-link-after` - `deploy` finds or creates the project by the app's name (or `--name`) and does not write `.prisma/local.json`. Run `npx prisma project link <app-name>` afterwards, or pass `--project`, before `service`, `build`, `git`, or `project variable` commands.
- `deploy-on-push` - Connect the repository in the Prisma Console (or `npx prisma git connect`), and Prisma Builds builds and deploys every push. The repository needs no workflow. Never add the `cloud-deploy-action` workflow to a repository Prisma Builds deploys: every push deploys twice. The workflow is for repositories connected before Prisma Builds; a repository that deploys from its own CI instead stays unconnected and uses a service token. See [`deploy-on-push.md`](references/deploy-on-push.md).
- `deploy-existing-app` - An existing single-service server deploys as it is, once it listens on `PORT` and reads its database URL from an env var. The Composer route (`module.mjs`, `src/service.mts`, `service.load().db.client`) is for apps that need it. See [`deploy-existing-app.md`](references/deploy-existing-app.md). In a Prisma 6 or 7 project, run the Prisma 8 CLI as `npx @prisma/cli@latest deploy`; the Composer route needs the app on Prisma 8 first (`prisma-postgres-upgrade`).
- `deploy-verify-url` - Take each service URL from the deploy output (`--json` result or `--report <path>`) and request it.

### 5. Operations (HIGH)

- `ops-logs` - `service logs <service>` reads the live version; `--version-id <id>` reads another, `--follow` streams.
- `ops-builds` - `build list` lists builds (Prisma Builds and workflow runs). `build logs` reads only GitHub Actions runs; a Prisma Builds log is in the Console.
- `ops-versions` - `service version promote <version-id>` rebuilds with production env vars. `service version rollback <service> --to <id> --confirm <id>` switches back without a rebuild.
- `ops-env-write-only` - `project variable add|update|delete --group <name>` (`production`, `preview`, or a custom group) and `project variable list`. Values are never returned and apply on the next deploy. A workspace without variable groups gets `VARIABLE.GROUPS_NOT_ENABLED`; use `project env add|update|list|delete --role production|preview` there. `project env` warns that it will soon be deprecated, and its `--branch` overrides are being removed.
- `ops-domains` - `service domain add <hostname> --service <service>`, create the CNAME it reports, then `service domain wait`. Production branch only. A Composer app can instead declare its hostname with `publicUrl()`; the deploy prints the DNS records to publish.
- `ops-secrets-once` - `postgres create`, `postgres connection create|rotate`, `postgres pitr restore`, and `bucket key create` print credentials once. Store them; never echo them.

### 6. Debugging (HIGH)

- `debug-error-code-first` - Read `error.code` and `nextActions` from `--json` output, or `failure.code` from the `--report` file, before changing anything.
- `debug-public-url` - Test the printed public URL, not `localhost`. A deploy that converged but does not answer is usually host binding, the port, or a crash at boot; read `service logs`.
- `debug-report-cli-bugs` - Report unresolvable CLI failures with `npx prisma feedback "<message>"` without secrets.

### 7. Automation (MEDIUM)

- `automation-create-prisma` - `create-prisma` scaffolds a new Prisma 8 project that is already a Composer app. Its `--json` mode deploys unless `--no-deploy` is passed.
- `automation-control-api` - `@prisma/composer/control` exposes `deploy`, `destroy`, `dev`, and `log` for Composer apps. Teardown of an environment is `destroy`; it reads only `PRISMA_SERVICE_TOKEN` and `PRISMA_WORKSPACE_ID`.
- `automation-rest-api` - Use `/v1/services`, `/v1/deployments/{deploymentId}/logs`, and `/v1/builds` from `https://api.prisma.io/v1/doc`. Do not build new deploy tooling on `@prisma/compute-sdk`.

## Preferred Workflow

1. Inspect `package.json` (is `prisma` 8.0.0-rc.37 or later a dev dependency, or is it Prisma 6 or 7, are there `build` and `start` scripts, are `@prisma/composer` packages installed?), `prisma.config.ts` (is there a `deploy` or `composer` section?), `module.ts`, and leftovers from the removed flow (`prisma.compute.ts`, `compute:deploy`).
2. Choose the path:
   - **One service, no Composer configuration:** keep it that way. Make the server listen on `PORT` and bind `0.0.0.0`, and read its database URL from an env var. Add a `service` section only to replace a command the deploy picks.
   - **Composer app, or an app that needs several services or declared databases:** install and declare it as [`app-composer-setup.md`](references/app-composer-setup.md) shows, pinning the Composer packages to the version that matches the installed `prisma` (0.45.0 for 8.0.0-rc.45; a mismatch stops with `CLI.SECOND_PACKAGE_COPY`). An existing Composer app moving to 0.45.0 also moves every `@prisma/orm-*` package to 8.0.0-rc.29 and follows the upgrade notes in the synced Composer and `prisma-8` skills: deploy the upgrade unchanged to every environment first, and note that an environment that set its own `DATABASE_URL` moves to Composer's new, empty database. Build, run `npx prisma dev`, and request each local URL it prints.
3. In a Prisma 8 project, or one with no `prisma`, install it and sync the package skills: `npm install -D prisma && npx prisma skills sync`. In a Prisma 6 or 7 project, run the commands below as `npx @prisma/cli@latest <command>` instead.
4. Run `npx prisma auth whoami --json`. If `.result.authenticated` is `false`, ask the user to run `npx prisma auth login`.
5. Deploy a preview with `npx prisma deploy --environment <name> --json` (a Composer app runs its build first), or production without `--environment` once the user confirms. A new project needs `PRISMA_REGION`.
6. Request each printed URL, then `npx prisma project link <app-name>` and `npx prisma service list --json` (add `--branch <environment>` for a preview).
7. For deploy on push, ask the user to connect the repository in the Console; Prisma Builds deploys every push from then on.
8. Report the app name, environment, service ids, URLs, and database ids. Never report secret values.

## Avoid

- Do not run `@prisma/cli app ...` or `database ...`, and do not create `prisma.compute.ts`.
- Do not run platform commands through a Prisma 6 or 7 `prisma` binary.
- Do not scaffold `module.ts`, `service.ts`, or a `deploy` section for a single-service app that needs no declared databases or buckets.
- Do not add `.github/workflows/prisma-deploy.yml` to a repository connected with Prisma Builds; each push would deploy twice.
- Do not read the port or connection strings from `process.env` in a Composer service.
- Do not expect a Composer app with an `entry` to run your build script, a `rawPostgres()` database without `migrate` to be migrated, or production data to be copied into an environment.
- Do not pass `--yes` to destructive commands; it cannot grant consent.
- Do not run `auth login` non-interactively, and do not run `git connect` without a person at a browser when the Prisma GitHub App does not cover the repository yet.
- Do not push to the default branch of a connected repository without the user's go-ahead; it deploys production.

## References

- [`cli-command-map.md`](references/cli-command-map.md): every verified command, global flags, JSON envelope, targeting, consent tokens
- [`deploy-existing-app.md`](references/deploy-existing-app.md): an existing app deployed as one service, the `service` section, and the Composer route for a `tsc` server
- [`deploy-on-push.md`](references/deploy-on-push.md): Prisma Builds, `git connect`, and the `prisma/cloud-deploy-action` workflow of repositories connected before it
- [`deploy-cli-and-ci.md`](references/deploy-cli-and-ci.md): `prisma deploy`, environments, credentials, output, CI, teardown
- [`app-composer-setup.md`](references/app-composer-setup.md): when to use Composer, the minimum declaration, region, databases, config and secrets, porting from `prisma.compute.ts`
- [`app-framework-builds.md`](references/app-framework-builds.md): build output and `build:` adapter per framework in a Composer app
- [`runtime-requirements.md`](references/runtime-requirements.md): Bun, host and port, 60-second first byte, WebSocket heartbeats and billing, sleep, keep-awake, regions
- [`ops-services-and-config.md`](references/ops-services-and-config.md): services, versions, logs, builds, domains, env vars, databases, buckets
- [`debug-deploy-failures.md`](references/debug-deploy-failures.md): symptoms, causes, and fixes
- [`automation-create-prisma.md`](references/automation-create-prisma.md): scaffolding a new Composer app
- [`automation-rest-api.md`](references/automation-rest-api.md): REST API paths, the control API, and the status of `@prisma/compute-sdk`

Docs: [Compute](https://www.prisma.io/docs/compute), [Deploy your first app](https://www.prisma.io/docs/prisma-compute/deploy), [`deploy` command](https://www.prisma.io/docs/cli/deploy), [Deploy on push](https://www.prisma.io/docs/compute/deploy-on-push), [Composer](https://www.prisma.io/docs/composer), [CLI reference](https://www.prisma.io/docs/cli).

## Feedback

`npx prisma feedback "<message>"` sends anonymous feedback to the CLI team with the CLI version, Node.js version, and OS platform. Add `--email <address>` for a reply. Never include tokens, connection URLs, or user data.
