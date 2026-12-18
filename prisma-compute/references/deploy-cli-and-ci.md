# deploy-cli-and-ci

Deploy with `prisma deploy`: one service or a Composer app, to production or another environment, from a workstation or from CI.

## Priority

HIGH

## Why It Matters

`deploy` chooses the project by the app's name rather than the directory link, and targets production unless told otherwise. A Composer app with an `entry` also does not run your build script. Getting any of these wrong ships stale code, deploys into the wrong project, or changes production by accident.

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
| Deploy a Composer app with an `entry` | `npm run build && npx prisma deploy` (entry from `entry` in the `deploy` section, or `--entry module.ts`) |
| Deploy a `config()` section given an object | `npx prisma deploy`; it builds each service |
| Run a Composer app locally, no credentials | `npm run build && npx prisma dev` |
| Deploy under another app name | `npx prisma deploy --name <name>` |
| Write the outcome as JSON | `npx prisma deploy --report deploy-report.json` |
| List what a Composer app deployed | `npx prisma deploy list --environment <name>` |

What `deploy` does depends on the repository:

- **No `deploy` or `composer` section in `prisma.config.ts`, or no `prisma.config.ts`:** it deploys the folder as one service. It works out the install (from the lockfile), `build` and start commands, prints them, and deploys them as a one-service `config()` section would. See [`deploy-existing-app.md`](deploy-existing-app.md). Needs `prisma` 8.0.0-rc.37 or later.
- **A `deploy` (or `composer`) section with `config()` given an object:** it installs and builds each service, then deploys the services, databases and buckets listed.
- **A section with `entry`, or `config()` given a function:** it loads the app's root (the `entry` module, or the function) and deploys every service, database and bucket it declares. It packages what your build already produced.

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
- After the first deploy, link the directory so other commands target the project: `npx prisma project link <app-name>`. Otherwise pass `--project <app-name>` to `service`, `build`, `git`, and `project variable` commands.

## Credentials

| Where | How |
|-------|-----|
| Workstation | `npx prisma auth login` once; later commands, including an agent's, reuse the stored session |
| CI or headless | `PRISMA_SERVICE_TOKEN` (a workspace service token from Console settings) and `PRISMA_WORKSPACE_ID` |
| Connected GitHub repository | Prisma Builds deploys every push; no credential in the repository. The `prisma/cloud-deploy-action` alternative uses OIDC. See [`deploy-on-push.md`](deploy-on-push.md) |

A non-empty `PRISMA_SERVICE_TOKEN` takes priority over stored sessions. A set-but-empty value is an error. Never print the token; check presence with `test -n "${PRISMA_SERVICE_TOKEN:-}"`.

A deploy never copies values from the shell or `.env` to the platform. Platform variables a Composer app declares with `variable()` must be set with `project variable add` before the deploy; a deploy stops when a required one has no value and names the command that sets it.

## Output

A Composer deploy prints each step and ends with the app tree: every authored name, the platform resource it became, and public URLs.

```text
my-app
├─ db    postgres-database db_def456
└─ api   compute-service cps_abc123
         https://xyz.ewr.prisma.build
```

A deploy without Composer first prints the commands it picked (`Install command: npm ci (from lockfile)`, `Build command: ...`, `Start command: ...`), then deploys like a Composer app, with the service at `<name>.web`.

`--json` prints JSON lines; the last is `{"kind":"result","envelope":...}`, and `envelope.result.nodes[].entities[]` holds each resource's `kind`, `id` and `url`. `--report <path>` (or `PRISMA_COMPOSER_REPORT_FILE`) writes the outcome as a version 3 report (`outcome`, `app.name`, `environment`, `nodes`), with `failure.code` when the deploy fails. Read the URLs and request each one:

```bash
npx prisma deploy --environment feat-search --json | tail -n 1 \
  | jq -r '.envelope.result.nodes[].entities[] | select(.kind == "compute-service") | .url'
```

```bash
curl -i https://xyz.ewr.prisma.build
```

## CI Without a Connected Repository

Any CI, GitHub Actions included, runs the same commands with `PRISMA_SERVICE_TOKEN` and `PRISMA_WORKSPACE_ID` as secrets (and `PRISMA_REGION` for the first deploy). Do not also connect the repository, or each push deploys twice.

```bash
npx prisma deploy --environment "pr-$PR_NUMBER" --json --no-interactive --report deploy-report.json > deploy.jsonl
tail -n 1 deploy.jsonl | jq -r '.envelope.result.nodes[].entities[] | select(.url) | .url'
```

A Composer app runs `npm ci && npm run build` first. `--build-id <id>` joins a build record your CI already created through `POST /v1/builds`.

## Teardown

The CLI has no `destroy` command, and `branch` has no delete.

- Connected GitHub repository: deleting the Git branch tears down the matching preview (services, databases, buckets). Production and the default branch are never torn down this way.
- Otherwise, for a Composer app: call `destroy` from `@prisma/composer/control` with an explicit `environment` (required, even for production). It needs `PRISMA_SERVICE_TOKEN` and `PRISMA_WORKSPACE_ID` in the environment and the app already built:

```ts
// destroy-environment.ts
import { destroy } from "@prisma/composer/control";
import prismaConfig from "./prisma.config.ts";

const result = await destroy({
  config: { value: prismaConfig.deploy, file: "prisma.config.ts" },
  environment: "pr-42",
});
if (!result.ok) throw new Error(`${result.failure.code}: ${result.failure.message}`);
```

`config` is the `deploy` section (`prismaConfig.composer` if the app still uses the old name) and the file that declares it. Pass `entry` when the section has none, and `name` when the app was deployed with `--name`. Destroying an environment removes its resources, branch, and data; destroying production removes its resources and deletes the project once it is empty. To remove a whole app with every environment, use `npx prisma project delete <project-id> --confirm <project-id>`. Get the user's confirmation first.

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
