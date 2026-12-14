# deploy-cli-and-ci

Deploy with `prisma deploy`: one service or a Composer app, to production or another environment, from a workstation or from CI.

## Priority

HIGH

## Why It Matters

`deploy` chooses the project by the app's name rather than the directory link, and targets production unless told otherwise. A Composer deploy also does not run your build script. Getting any of these wrong ships stale code, deploys into the wrong project, or changes production by accident.

## Commands

```bash
npx prisma deploy --help
npx prisma dev --help
```

| You want to | Run |
|-------------|-----|
| Deploy one service (no Composer config) | `npx prisma deploy`; it installs and builds first |
| Deploy a preview environment | `npx prisma deploy --environment <name>` |
| Deploy production | `npx prisma deploy` |
| Deploy a Composer app | `npm run build && npx prisma deploy` (entry from `entry` in the `composer` section, or `--entry module.ts`) |
| Run a Composer app locally, no credentials | `npm run build && npx prisma dev` |
| Deploy under another app name | `npx prisma deploy --name <name>` |
| Write the outcome as JSON | `npx prisma deploy --report deploy-report.json` |
| List what a Composer app deployed | `npx prisma deploy list --environment <name>` |

What `deploy` does depends on the repository:

- **No `composer` section in `prisma.config.ts`, or no `prisma.config.ts`:** it deploys the folder as one service. It installs from the lockfile, runs the `build` script, detects the start command, and uploads what the service needs. See [`deploy-existing-app.md`](deploy-existing-app.md). Needs `prisma` 8.0.0-rc.37 or later.
- **A `composer` section:** it loads the module named by `entry` (or `--entry`) and deploys every service, database and bucket it declares. It packages what your build already produced.

Older releases took the entry as a positional argument (`deploy module.ts`) and previews as `--stage`. Both now fail: `CLI.INVALID_ARGUMENTS` and `CLI.COMMAND_MOVED`.

## Before Deploying

1. One service: make sure the server listens on `PORT` and binds `0.0.0.0`. Composer app: build, then run `npx prisma dev` and request each local URL it prints. It runs the same pipeline against local emulators, with a real local Postgres, and needs no account. `Ctrl-C` leaves local data in place.
2. Check auth: `npx prisma auth whoami --json`. If no one is signed in, ask the user to run `npx prisma auth login`; it opens a browser and cannot be done by an agent.
3. For a new project, set a region: `PRISMA_REGION`, or `prismaCloud({ region })` in a Composer app's `prisma.config.ts`.
4. Decide the target with the user. No `--environment` changes production.

## Production and Environments

- No `--environment`: production. In platform terms the app is a project named after the app, and production is its default branch.
- `--environment <name>`: a complete, isolated copy of the app as a preview branch of the same project, with its own services and configuration, and for a Composer app its own declared databases and buckets. Only the code is shared. The name must be a valid Git ref name; an invalid one fails the deploy.
- A service without Composer reads its database from an env var such as `DATABASE_URL`, so an environment is only as separate as that variable's preview-scoped value.
- Redeploying is idempotent: the deploy compares the app with the recorded deploy state and applies the difference. Removing a `provision()` from a Composer module deletes that resource on the next deploy. A deploy never deletes the last service, the project, or a branch.
- Deploy state lives on the platform, per branch, so a workstation and CI see the same state. Concurrent deploys of one environment take turns through a lease; a second deploy fails while the first holds it, and a crashed deploy's lease expires after about a minute.

## Which Project

The deploy finds the project in the workspace by the app's name and creates it if none exists: `--name`, else the root module's name for a Composer app, else `name` in `package.json` or the folder name for one service. It does not read or write `.prisma/local.json`, and it has no `--project` flag.

- A project with the same name that this app did not create can stop the deploy. Deploy with `--name <unique-name>` or rename the app.
- After the first deploy, link the directory so other commands target the project: `npx prisma project link <app-name>`. Otherwise pass `--project <app-name>` to `service`, `build`, `git`, and `project env` commands.

## Credentials

| Where | How |
|-------|-----|
| Workstation | `npx prisma auth login` once; later commands, including an agent's, reuse the stored session |
| CI or headless | `PRISMA_SERVICE_TOKEN` (a workspace service token from Console settings) and `PRISMA_WORKSPACE_ID` |
| Connected GitHub repository | Prisma Builds deploys every push; no credential in the repository. The `prisma/cloud-deploy-action` alternative uses OIDC. See [`deploy-on-push.md`](deploy-on-push.md) |

A non-empty `PRISMA_SERVICE_TOKEN` takes priority over stored sessions. A set-but-empty value is an error. Never print the token; check presence with `test -n "${PRISMA_SERVICE_TOKEN:-}"`.

Input fields bound with `envParam`/`envSecret` in a Composer app are stored per environment. A fresh environment starts with none, so CI must export those values; the first deploy copies missing names from the shell to the environment.

## Output

A Composer deploy prints each step and ends with the app tree: every authored name, the platform resource it became, and public URLs.

```text
my-app
├─ db    postgres-database db_def456
└─ api   compute-service cps_abc123
         https://xyz.ewr.prisma.build
```

A deploy without Composer first prints the install and build output, the start command it picked, and what the upload holds (`Build output: ... traced from server.js`).

`--report <path>` (or `PRISMA_COMPOSER_REPORT_FILE`) writes the outcome as JSON, including `failure.code` when the deploy fails. Request each service URL after the deploy:

```bash
curl -i https://xyz.ewr.prisma.build
```

## CI Without GitHub

Any CI runs the same commands with the two credential variables as secrets:

```bash
npx prisma deploy --environment "pr-$PR_NUMBER" --json --report deploy-report.json
```

A Composer app runs `npm ci && npm run build` first. `--build-id <id>` joins a build record your CI already created through `POST /v1/builds`.

## Teardown

The CLI has no `destroy` command, and `branch` has no delete.

- Connected GitHub repository: deleting the Git branch tears down the matching preview (services, databases, buckets). Production and the default branch are never torn down this way.
- Otherwise, for a Composer app: call `destroy` from `@prisma/composer/control` with an explicit target. It needs `PRISMA_SERVICE_TOKEN` and `PRISMA_WORKSPACE_ID` in the environment and the app already built:

```ts
// destroy-stage.ts
import { destroy } from "@prisma/composer/control";
import prismaConfig from "./prisma.config.ts";

const result = await destroy({
  entry: "module.ts",
  config: { value: prismaConfig.composer, file: "prisma.config.ts" },
  target: { kind: "stage", stage: "pr-42" },
});
if (!result.ok) throw new Error(`${result.failure.code}: ${result.failure.message}`);
```

This shape is from `@prisma/composer` 0.28.0, where `config` is required: the `composer` section and the path of the file that declares it. Current releases take `environment: "pr-42"` (or `"production"`) in place of `target`; check the installed `prisma-composer-core-concepts` skill. Pass `name` when the app was deployed with `--name`. Destroying an environment removes its resources, branch, and data; destroying production removes its resources and deletes the project once it is empty. Get the user's confirmation first.

## Bad

```bash
npx prisma deploy module.ts --stage feat-search
```

The positional entry fails with `CLI.INVALID_ARGUMENTS` and `--stage` with `CLI.COMMAND_MOVED`. In a Composer app, deploying without a build also ships whatever stale output is on disk.

## Good

```bash
npx prisma auth whoami --json
npx prisma deploy --environment feat-search --json --report deploy-report.json
npx prisma project link my-app
npx prisma service list --branch feat-search --json
```

In a Composer app, run `npm run build` and `npx prisma dev` first.

## References

- [`deploy` command](https://www.prisma.io/docs/cli/deploy)
- [Deploying](https://www.prisma.io/docs/composer/deploying)
- [Local development](https://www.prisma.io/docs/composer/local-development)
