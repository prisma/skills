# debug-deploy-failures

Diagnose Compute failures from the error code first, then the symptom.

## Priority

HIGH

## Why It Matters

Most failures carry a structured code and a `nextActions` list that names the fix. Guessing from the message, or retrying commands from the removed CLI, wastes the user's time and can deploy into the wrong place.

## First Checks

```bash
npx prisma --version
npx prisma auth whoami --json
npx prisma project show --json
ls module.ts prisma.config.ts package.json
grep -n '"build"\|"start"' package.json
node --version
test -f .env && sed 's/=.*/=<redacted>/' .env
```

Re-run the failing command with `--json` (and `--report deploy-report.json` for `deploy`) and read `error.code`, `error.why`, and `nextActions` (for `deploy`, on the last line's `envelope`). Never print token or connection-string values.

## CLI and Setup

| Symptom | Cause | Fix |
|---------|-------|-----|
| `CLI.UNKNOWN_COMMAND` for `app`, `database`, `agent`, `destroy`, `compute` | The command was removed | Use the replacement in the SKILL.md table |
| `CLI.INVALID_ARGUMENTS` with `Too many arguments` on `deploy module.ts` or `dev module.ts` | The entry is no longer positional | Set `entry` in the `deploy` section, or pass `--entry module.ts` |
| `CLI.COMMAND_MOVED` on `--stage` | Renamed | `--environment <name>` |
| `Unknown command "auth"` or `"deploy"`, or `prisma dev` starts a database server | A Prisma 6 or 7 `prisma` binary | Install `prisma` 8.x as a dev dependency, or use `npx @prisma/cli@latest` |
| `ERR_UNKNOWN_FILE_EXTENSION` | Node.js too old to load `module.ts`. Composer supports 22.18 or newer on the 22 line, 24.11 or newer on the 24 line, or 26 or newer | Upgrade Node.js |
| `CLI.CONFIG_UNREADABLE` with a module error from `effect` | Another `effect` version hoisted over the one `@prisma/composer` pins (4.2.0 since Composer 0.44.0) | Match the app's `effect` to `@prisma/composer`'s `dependencies.effect`, or force it with `overrides` (npm), `pnpm.overrides` or `pnpm-workspace.yaml` `overrides` (pnpm), `resolutions` (Yarn); reinstall |
| `CLI.CONFIG_SECTION_INVALID` with `CONFIG.SECTION_MISSING` | The repository is a Composer app (`--entry` names a file that exists, or a `prisma-composer.config.*` is present) but `prisma.config.ts` has no `deploy` (or `composer`) section. `prisma dev` and `deploy list` always need the section | Add the section ([`app-composer-setup.md`](app-composer-setup.md)), or drop `--entry` to deploy one service |
| `CONFIG.ENTRY_MISSING` | The section names no `entry` (or `app`) and no `--entry` was passed | Add `entry: "./module.ts"` to the section |
| `CONFIG.FILE_RETIRED` or `CONFIG.FIELD_RETIRED` | A `prisma-composer.config.ts` or `configPath` from an older Composer | Move `extensions` and `state` into the `deploy` section and delete the old file |
| `CONFIG.SECTION_TWICE` | `prisma.config.ts` has both `deploy` and `composer` | Keep `deploy` |
| `CLI.SECOND_PACKAGE_COPY` | `prisma` and the app's `@prisma/composer*` or `@prisma/orm-*` packages are different releases | Install the Composer and ORM versions that `prisma` depends on (`npm view prisma@<version> dependencies`), each exact |
| `ASSEMBLE.EXTENSION_MISSING` | A service uses `nextjs()` but `nextjsBuild()` is not in `extensions` | Add `nextjsBuild()` from `@prisma/composer/nextjs/control` |
| `COMPOSE.GRAPH_INVALID` naming an id | A provision id or service name with a hyphen or other non-alphanumeric character | Use `[A-Za-z0-9]` only; at least three characters for provision ids |
| Bun APIs fail while the CLI loads `module.ts` | The `prisma` bin runs under Node | `bun node_modules/.bin/prisma deploy` |

## Auth and Project

| Symptom | Cause | Fix |
|---------|-------|-----|
| `VARIABLE.GROUPS_NOT_ENABLED` from `project variable` | The workspace has no variable groups | Use `project env add KEY --role production` (and `--role preview`) |
| `CLI.CREDENTIALS_REQUIRED` | No session and no service token | Ask the user to run `npx prisma auth login`; in CI set `PRISMA_SERVICE_TOKEN` and `PRISMA_WORKSPACE_ID` |
| Error about a blank `PRISMA_SERVICE_TOKEN` | The variable is set but empty | Unset it or provide a token |
| Commands act in the wrong workspace | Another stored session is current, or a service token overrides it | `auth workspace list --json`, then `auth workspace use <id>`; unset `PRISMA_SERVICE_TOKEN` to use sessions |
| `PROJECT.SETUP_REQUIRED` after a successful deploy | `deploy` does not link the directory | `npx prisma project link <app-name>` or pass `--project` |
| `project "<name>" does not exist yet and no deploy region is configured` | First deploy without a region | `PRISMA_REGION`, or `prismaCloud({ region })` in a Composer app |
| Deploy refuses an existing project name (`HostedStateBootstrapError`, or `a project with this name already exists`) | A project with the app's name exists that this app did not create | `deploy --name <unique-name>`, or rename the app |
| Deploy fails immediately naming another holder | Another deploy of the same environment holds the state lease | Wait for it; a crashed deploy's lease expires after about a minute |

## Deploy Without Composer

| Symptom | Cause | Fix |
|---------|-------|-----|
| `DEPLOY.SERVICE_INSTALL_FAILED` | The install command from the lockfile failed | Run it locally and fix what it reports, or set `install` in the `service` section of `prisma.config.ts`. `meta.output` holds the end of its output |
| `DEPLOY.SERVICE_BUILD_FAILED` | The `build` script failed | Run `npm run build` locally and fix it, or set `build` in the `service` section (`null` skips it) |
| `DEPLOY.SERVICE_NO_START` | No `start` script (or it runs a dev server), no server file or static site in the build output, no entry file such as `index.ts` | Add a `start` script, or set `start` or `static` in the `service` section |
| `DEPLOY.SERVICE_FILES_OUTSIDE_FOLDER`, or a deploy error naming the first file outside the service folder | The server imports files from outside its folder, as a member of an npm, pnpm, Yarn or Bun workspace does | Deploy a folder that installs its own packages; workspace members cannot deploy as one service yet |
| A warning that the whole folder and `node_modules` were uploaded | The server's imports could not be followed | Expect slower starts; read the warning's reason |
| Deployed, but the URL times out or returns 502 | The server ignores `PORT`, or binds `localhost` | Listen on `process.env.PORT` and bind `0.0.0.0`, or set `port` in the `service` section |
| Queries fail on Compute but work locally | `DATABASE_URL` is not set on the project, or holds `-` from an older Composer release | `npx prisma project variable add DATABASE_URL --group production` (and `--group preview`), then redeploy |

## Composer Deploy Pipeline

| Symptom | Cause | Fix |
|---------|-------|-----|
| `ASSEMBLE.BUILD_FAILED` | The built entry or directory is missing or invalid (no build, wrong path, symlinks in a `dir` build) | Run the build and check that `entry`/`dir` match its output, relative to `service.ts` |
| `ASSEMBLE.SERVICE_MISSING` | The module provisions no service | Provision at least one `compute()` service |
| `DEPLOY.STAGE_INVALID` | The environment name is not a valid Git ref name | Rename the environment |
| A connection input "declares param ..., but its producer ... did not supply it" | An authored connection or extension does not supply a declared value | Fix the producer's outputs; mark the param optional only if absent is valid |
| Deploy fails early naming a missing variable | A platform variable the app declares with `variable()` has no value; the deploy never copies it from the shell | Set it with the `project variable add` command the error names |
| `No provider is registered for resource type 'PrismaCloud.ServiceVariableNames'` | The environment was deployed with Composer 0.45.0 or later, and this deploy uses an older one | Upgrade `prisma` and the Composer packages; never clear the deploy state |
| A changed `publicUrl()` hostname fails the first deploy after upgrading to Composer 0.45.0 | That deploy must not also change a hostname or the service it targets | Deploy once unchanged, then change it |
| `MIGRATION_PATH_NOT_FOUND` | A `postgres(contract)` schema change has no committed migration | `prisma contract emit`, `prisma migration plan --name <slug>`, commit `migrations/` |
| `DEPLOY.ENGINE_FAILED` | The deploy engine or the platform rejected the generated stack | Read the engine lines in the error; it names `.prisma-composer/alchemy.run.ts` and a command that reproduces the failure |
| `DEPLOY.BUILD_REQUIRED` from `destroy` | `destroy` packages the built app too | Build, then destroy |

## Deployed but Not Working

| Symptom | Cause | Fix |
|---------|-------|-----|
| Public URL times out or returns 502 at once | Listener on `localhost`, wrong port, or a crash at boot | Bind `0.0.0.0` on `service.port()`; read `npx prisma service logs <service>` |
| `Cannot find package`, `Cannot find module`, or `ENOENT while resolving package` in logs | The build left a package as an import, and the default `dependencies: "bundled"` ships only the build output | Bundle every dependency (`bun build --target=bun`), or set `dependencies: "external"` on `node()` so the deploy stages the installed packages |
| 502s in a loop after the app was idle | A database client dies when idle connections close | Small reconnect-friendly pool; log `uncaughtException` and `unhandledRejection` instead of exiting |
| `504 Gateway Time-out` with an `openresty` body after about 60 seconds | The handler sent nothing for 60 seconds | Respond first, continue under `waitUntil`, or queue the work |
| Background work stops or never finishes | The instance slept | `waitUntil` or `KeepAwakeGuard` from `@prisma/compute`; persist progress |
| `401` from a deployed `/rpc/<method>` | Composer's service-key check; only wired consumers may call | Test through a consumer or locally; not a deploy failure |
| `RUNTIME.TEMPORAL_UNAVAILABLE` or a failure on the first timestamp read | No global `Temporal` on the runtime | Import a Temporal polyfill at the server entry, or use string column types |
| Next.js page shows build-time or missing values from `service.load()` | The route was prerendered | `export const dynamic = "force-dynamic"` |
| `ECONNRESET` calling another service | The callee was cold-starting | Retry |
| A changed env var has no effect | Values resolve at deploy time | Redeploy (or promote) |
| A resource disappeared after a deploy | Its `provision()` was removed from `module.ts` | Restore the declaration and redeploy |
| A preview's database is empty | Environments get their own new databases for databases a Composer module declares | Seed it; production data is never copied |
| A preview writes to the production database | A service without Composer reads `DATABASE_URL`, and previews have no preview-scoped value | `npx prisma project variable add DATABASE_URL --group preview` with a non-production database |

## Deploy on Push

| Symptom | Cause | Fix |
|---------|-------|-----|
| Every push deploys twice | The repository has Prisma Builds and the `cloud-deploy-action` workflow | Delete `.github/workflows/prisma-deploy.yml` ([`deploy-on-push.md`](deploy-on-push.md)) |
| A Prisma Builds build failed | Install, build, or start failed in the sandbox | Read the build's log in the Console (`build logs` reads only GitHub Actions runs); fix as in Deploy Without Composer, or merge the setup agent's fix pull request |
| Push deploys nothing on a workflow-only repository | No workflow on the pushed branch | Connect with Prisma Builds, or add the workflow to that branch |
| Green run with `skipped-no-credential` | Repository not connected, no `id-token: write`, or a fork | Connect the repository, add the permission |
| `CLI.UNKNOWN_COMMAND` inside the action | Action release v1.5.0 or older | Use `prisma/cloud-deploy-action@v1` |
| Job summary or `urls` output missing services after upgrading to Composer 0.45.0 | Action older than v1.13.1, which cannot read the version 3 run report | Use `@v1` (v1.13.1 or later) |
| Install step fails on pnpm or Yarn in a Composer app | The action auto-detects npm and Bun only | Set `install-command` |

## Custom Domains

`npx prisma service domain show <hostname> --service <service> --json` prints the state and the DNS record it expects. `SERVICE.DOMAIN_DNS_NOT_CONFIGURED` means the CNAME is not visible yet; create it, then run `add` again. After fixing DNS on a `failed` domain, run `service domain retry`. `SERVICE.BRANCH_NOT_DEPLOYABLE` means a preview branch was targeted; domains are production only.

## Local Development

- `prisma dev` runs Composer apps only. Run a single service with its own start command and `PORT` set.
- `dev` lists services from other apps: the emulators are shared machine-wide daemons. Ignore names not in your `module.ts`.
- `dev --fresh` fails for an app with a database in this release. Follow the reset steps in [Local development](https://www.prisma.io/docs/composer/local-development#whats-local-vs-whats-real).
- Windows is not supported for the local stack.

## Report CLI Bugs

When a failure survives these checks or the CLI reports an internal error, send it to the CLI team without secrets:

```bash
npx prisma feedback "deploy failed with DEPLOY.UNEXPECTED: <first error line>"
```

## Bad

Retrying `bunx @prisma/cli@latest app deploy --prod --yes` after `CLI.UNKNOWN_COMMAND`, or editing code before reading `error.code`.

## Good

Re-run with `--json --report deploy-report.json`, read `error.code` or `failure.code`, apply the fix this table names, and deploy again (a Composer app rebuilds first).

## References

- [Deploying](https://www.prisma.io/docs/composer/deploying)
- [Request timeout](https://www.prisma.io/docs/compute/request-timeout)
- [CLI error reference](https://www.prisma.io/docs/cli/error-reference)
