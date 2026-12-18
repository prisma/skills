# deploy-on-push

Connect a GitHub repository to a project, and Prisma Builds builds and deploys every push. Repositories connected before Prisma Builds deploy through a `prisma/cloud-deploy-action` workflow instead.

## Priority

HIGH

## Why It Matters

Once a repository is connected, a push to the default branch deploys production without any further prompt, and every other pushed branch gets a preview. The repository needs no Prisma file, no setup pull request, and no GitHub Actions workflow. Adding the `cloud-deploy-action` workflow to a repository that Prisma Builds deploys makes every push deploy twice.

## How It Works

1. **The connection.** Connect the repository to a project in the [Prisma Console](https://console.prisma.io), from the project's import or create page, or run `npx prisma git connect`. Connecting installs the Prisma GitHub App (if needed), links the repository, and starts the first production build from the default branch.
2. **Prisma Builds.** For every push, Prisma checks out the commit, builds it in a short-lived sandbox, and deploys it the way `npx prisma deploy` would. A repository without a Composer configuration deploys as one service, with its own install, build and start scripts. A repository with a Composer module deploys every service, database and bucket the module declares.
3. **Branches.** A push to the default branch deploys production. Every other pushed branch gets a preview with its own URL and services, and deleting the branch removes the preview.

If Prisma cannot build the repository as it is, the Console's setup agent opens a pull request that holds only the code fix; merging it starts the production build. That pull request adds no workflow.

## Previews and Databases

- A preview gets its own new database only for databases a Composer module declares. Production data is never copied into it.
- An app without Composer reads its database from `DATABASE_URL` (or a similar variable), so a preview is only as separate as that variable's preview-scoped value. Set a preview `DATABASE_URL` that points at a non-production database: `npx prisma project variable add DATABASE_URL --group preview`.
- Variables resolve at deploy time, so a changed value applies from the next push.

## Setup From the CLI

```bash
npx prisma project link <app-name>          # or `project create <app-name>`; deploy does not link the directory
npx prisma git connect                      # uses the origin remote
```

`git connect` fails with `PROJECT.SETUP_REQUIRED` when the directory is not linked. If the Prisma GitHub App does not cover the repository yet, it opens the install page in a browser and waits, so a person has to finish that step; with `--no-interactive` it fails with `CLI.INTERACTION_REQUIRED`. Once the app covers the repository, the command needs no browser.

`git connect` links with Prisma Builds, like the Console, so the repository needs no workflow. `--json` prints JSON lines; the last line's `envelope.result.repositoryConnection.builder` is `prisma` for Prisma Builds, `github_actions` for the workflow.

## Checking a Push

```bash
npx prisma build list --json | jq '.result.items[] | {state, branch: .branch.name, createdAt}'   # newest first
npx prisma build list --state failed
npx prisma service list --branch <git-branch> --json
```

- The Console shows each build, its log, and the deployed URL.
- `npx prisma build logs` reads only GitHub Actions runs. For a Prisma Builds build, read the log in the Console.
- A failed build of a service without Composer is often a server that does not listen on `PORT`, or a missing `build` or `start` script (`DEPLOY.SERVICE_BUILD_FAILED`, `DEPLOY.SERVICE_NO_START`).
- Deleting the Git branch removes the preview's services, databases, and buckets. Production and the default branch are never torn down.

## The GitHub Actions Alternative

[`prisma/cloud-deploy-action`](https://github.com/prisma/cloud-deploy-action) is for repositories connected before Prisma Builds, which keep deploying through it. A repository connected now always gets Prisma Builds, so adding the workflow there deploys every push twice. Use one or the other, never both: to move a repository to Prisma Builds, delete `.github/workflows/prisma-deploy.yml`.

For a repository that should deploy from its own CI and is not connected, use a plain job with a service token instead ([`deploy-cli-and-ci.md`](deploy-cli-and-ci.md#ci-without-a-connected-repository)), or this action with `PRISMA_SERVICE_TOKEN` in the step's `env`.

The workflow uses the same repository connection: a run exchanges its GitHub OIDC token for a 30-minute workspace token, so it needs no stored secret.

```yaml
# .github/workflows/prisma-deploy.yml
name: prisma-deploy

on:
  push:

concurrency:
  group: prisma-deploy-${{ github.ref }}
  cancel-in-progress: false

permissions:
  contents: read
  id-token: write

jobs:
  deploy:
    if: github.ref_type == 'branch'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - uses: oven-sh/setup-bun@v2
      - uses: prisma/cloud-deploy-action@v1
        with:
          build-command: npm run build
```

- `id-token: write` is required for the OIDC exchange.
- Bun 1.3.10 or newer must be on the runner `PATH`; `oven-sh/setup-bun@v2` provides it.
- GitHub reads the workflow from the pushed commit, so a branch created before the file existed deploys nothing until it contains the file.

Inputs (from `action.yml` in v1.13.1, the first release that reads Composer 0.45.0's version 3 run report; `@v1` points at it):

| Input | Default | Notes |
|-------|---------|-------|
| `build-command` | `npm run build` | Composer mode: run verbatim; `none` skips the build. Not used in single-app mode, where the Prisma CLI builds the service |
| `install-command` | auto | `npm ci` or `bun install --frozen-lockfile` from the lockfile; a Composer module with pnpm or Yarn must set it |
| `module` | auto | The Composer entry. Empty uses `module.ts` when it exists, else an app in the `deploy` (or `composer`) section of `prisma.config.ts`; a repository with neither deploys in single-app mode |
| `name` | auto | Single-app mode only: the name to deploy under, else `name` in `package.json`, else the folder name |
| `environment` | derived | Empty: the default branch is production, other branches become an environment of the same name. `stage` is its deprecated older name |
| `working-directory` | `.` | For monorepos |
| `prisma-version` | empty | Composer mode: used only when the repository has no `prisma` dev dependency, and empty then refuses to deploy. Single-app mode: always runs this version, else the newest, except that a repository with a `prisma.config.ts` and its own `prisma` runs its own when this is empty. Set an exact version |
| `mode` | `deploy` | `destroy` was not verified against the current CLI; try it on a throwaway environment first |

Outputs: `outcome` (`succeeded`, `failed`, `skipped-no-credential`), `url` (root service), `urls` (JSON map of service address to URL), `build-id`, `report-path`. Repositories that are not connected can pass `PRISMA_SERVICE_TOKEN` from a secret in the step's `env`; an explicit token wins over OIDC.

When a workflow run fails:

- `outcome: skipped-no-credential` means the repository is not connected, `id-token: write` is missing, or the run came from a fork.
- `CLI.UNKNOWN_COMMAND` in the deploy step means an action release up to v1.5.0, which called the removed `prisma composer` commands. Use `@v1`.
- `npx prisma build logs --errors` prints the error lines of the newest run.

## Bad

Adding `.github/workflows/prisma-deploy.yml` to a repository that was connected in the Console. Prisma Builds and the workflow each deploy every push.

Scaffolding `module.ts` and `service.ts` in a single-service app only so that pushes deploy. Prisma Builds deploys the repository without them.

## Good

Make the server listen on `PORT`, ask the user to connect the repository in the Console, push a non-default branch first, confirm its preview URL with `npx prisma service list --branch <git-branch>`, and only then merge to the default branch with the user's go-ahead.

## References

- [Deploy on push](https://www.prisma.io/docs/compute/deploy-on-push)
- [GitHub integration](https://www.prisma.io/docs/compute/github)
- [`git` command](https://www.prisma.io/docs/cli/git)
- [prisma/cloud-deploy-action](https://github.com/prisma/cloud-deploy-action)
