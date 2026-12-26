# deploy-existing-app

Deploy an existing server on Compute. First choice: deploy it as one service, with no Composer
files. The Composer route, for a Prisma 8 server built with `tsc` that needs declared databases,
follows below.

## Priority

CRITICAL

## Why It Matters

`npx prisma deploy` (`prisma` 8.0.0-rc.37 or later) deploys a repository with no `deploy` or `composer` section in `prisma.config.ts`, or no `prisma.config.ts` at all, as one service. It runs the repository's own install, build and start scripts. Scaffolding `module.ts`, `service.ts` and the
Composer packages into such an app adds files, pinned versions and failure points the deploy does
not need. Use Composer only when the app needs several services, databases or buckets declared
in code, previews with their own new databases, or migrations applied on deploy.

## First Choice: Deploy It As It Is

What the deploy runs:

- **Install** from the lockfile.
- **Build**: the `build` script of `package.json`.
- **Start**: the first of the `start` script (unless it runs a development server), a server file or static site the build wrote, or an entry file such as `index.ts`. A Next.js app with no `start` script is uploaded as its standalone output.
- The deploy prints the three commands it picked, then deploys them as a one-service `config()` section would; the service's address is `<name>.web`, and it receives `WEB_URL`, its own public URL.
- The upload holds what the start command loads (source files and the `node_modules` files it imports), the standalone output, or the folder of static files. `.git` and `.env*` files are never uploaded.

What the app must do:

- Listen on the port in `PORT` and bind `0.0.0.0`:

  ```typescript
  app.listen(Number(process.env.PORT ?? 3000), "0.0.0.0");
  ```

- Read its database and secrets from environment variables, set on the project with `npx prisma project variable add DATABASE_URL --group production` (and `--group preview` with a non-production database). Ask the user for values; never invent them. If the project holds a
  `DATABASE_URL` of `-`, an older Composer release wrote it; replace it.
- Install its packages in its own folder. A member of an npm, pnpm, Yarn or Bun workspace stops with an error naming the first file outside the folder (`DEPLOY.SERVICE_FILES_OUTSIDE_FOLDER` when the CLI builds it).

Deploy a preview first, then production with the user's go-ahead:

```bash
npx prisma auth whoami --json
PRISMA_REGION=eu-central-1 npx prisma deploy --environment preview --json   # the region the user chose; first deploy only
npx prisma project link <app-name>
npx prisma deploy --json                                                     # production
```

The service deploys under `--name`, else `name` in `package.json`, else the folder name. In a
Prisma 6 or 7 project, `npx prisma` is that version's ORM CLI, so run
`npx @prisma/cli@latest deploy` instead. After the deploy, request every page, including ones
that read files at runtime such as templates in `views/`.

To replace a command the deploy picks, add a `service` section to `prisma.config.ts`. Every field
is optional:

```typescript
// prisma.config.ts
import { definePrismaConfig } from "prisma/config";

export default definePrismaConfig({
  service: {
    build: "npm run build",
    start: "node dist/server.js",
  },
});
```

| Field | Meaning |
|-------|---------|
| `install` | The install command |
| `build` | The build command; `null` skips the build |
| `start` | The command that starts the server |
| `static` | A folder of static files to serve, in place of `start` |
| `port` | The port the server listens on; without it, the server reads `PORT` |

No way to start the service stops the deploy with `DEPLOY.SERVICE_NO_START` before anything is created. A failed install or build stops it too: with `DEPLOY.SERVICE_INSTALL_FAILED` or `DEPLOY.SERVICE_BUILD_FAILED` (whose `meta.output` holds the end of the command's output) when the CLI builds the folder to find the start command, otherwise with Composer's deploy error, which prints the command's output. Run the same command locally to fix it.

For deploy on push, connect the repository in the Console: Prisma Builds deploys it the same way
on every push, with no workflow. See [`deploy-on-push.md`](deploy-on-push.md).

## The Composer Route

The rest of this file deploys an existing Prisma 8 server built with `tsc` as a Composer app:
finish a setup pull request the Console opened, or write the same files without one.

With the Composer releases this route was verified on, `DATABASE_URL` on Compute is a reserved
variable holding the placeholder `-`. An app that keeps reading it deploys, then fails every query
with `P1001` and `host: "base"`. And only the build output (`dist/`) ships, so anything the server
loads from outside it is missing at runtime.

The app must be on Prisma 8 first. A Prisma ORM 6 or 7 app upgrades with the
`prisma-postgres-upgrade` skill to 8.0.1, then follows the
[Compute guide](https://www.prisma.io/docs/guides/compute/deploy-existing-app) for the Composer route.

Fixes 1 to 3 and 5 work around gaps in setup pull requests, which the Console is fixing. Read
what the pull request already contains first, and only change what it gets wrong.

A `tsc` app loads its service from `dist/`, so it uses `module.mjs` and `src/service.mts`
rather than the `module.ts` and `service.ts` the rest of this skill shows, and deploys with
`dependencies: "external"` instead of a `bun build` bundle.

### Versions

An app on `@prisma/orm-postgres` 8.0.1, such as one that `prisma-postgres-upgrade` just upgraded, needs `@prisma/composer` and `@prisma/composer-prisma-cloud` 0.47.0. This route is written for Composer 0.34.0, so for such an app follow the [Compute guide](https://www.prisma.io/docs/guides/compute/deploy-existing-app) instead.

This route was verified with Composer `0.34.0` and `@prisma/orm-postgres` `8.0.0-rc.20`, which the Console's setup installed at that time; it now installs Composer 0.47.0, which needs 8.0.1. Follow the route only for an app that is still on 8.0.0-rc.20, and install the Composer packages with `--save-exact` at the version its setup pull request wrote, or at `0.34.0` if it has none. Do not mix in a newer Composer: each Composer release works only with the ORM and `prisma` versions it was released with, and a mismatch stops with `CLI.SECOND_PACKAGE_COPY`. Use Node.js 24.11 or newer locally: `prisma dev` refuses Node.js 22.

`entry` in the section and `--entry` came with Composer 0.35.0. On the 0.34.0 route, check `npx prisma deploy --help`: if it rejects them, leave `entry` out of the section and pass the module as an argument (`npx prisma deploy module.mjs`, `npx prisma dev module.mjs`).

Moving such an app to 8.0.1 is an upgrade in two steps. The first goes to `prisma` 8.0.0-rc.45, Composer 0.45.0 and ORM 8.0.0-rc.29; the second is [Upgrading to Prisma ORM 8.0.1](https://www.prisma.io/docs/composer/deploying#upgrading-to-prisma-orm-801). For the first, follow the ORM's upgrade guides in the synced `prisma-8` skill, then the "Upgrading from Composer ..." notes in the synced `prisma-composer-core-concepts` skill. On the releases of the first step the section is named `deploy` (`composer` still works), the root is `appRoot()`, `envSecret()` is replaced by `variable.secret()`, and values are set with `project variable add`. Composer 0.45.0 also gives each service Composer's own `DATABASE_URL`: an environment that set its own value moves to Composer's database, which starts empty, so move the data first.

### What the setup pull request adds

On branch `prisma-cloud/setup`: `module.mjs`, a root `service.mjs`, a `composer` section in
`prisma.config.ts`, and the Composer packages. It keeps the `prisma` and `@prisma/orm-postgres`
versions already in `package.json`. For a repository Prisma Builds deploys, it holds no workflow,
and a repository that deploys as it is gets no setup pull request at all. Only a repository on
the GitHub Actions route also gets `.github/workflows/prisma-deploy.yml`. The setup branch deploys
as a preview; merging deploys production.

### Without a setup pull request

When there is no setup pull request, write these, then apply fixes 1 to 6.

- Install `@prisma/composer` and `@prisma/composer-prisma-cloud` at the version above.
- Add to `prisma.config.ts`:

  ```typescript
  import { defineConfig as composer } from "@prisma/composer/config";
  import { nodeBuild } from "@prisma/composer/node/control";
  import { prismaCloud, prismaState } from "@prisma/composer-prisma-cloud/control";
  // inside definePrismaConfig({ ... }):
  composer: composer({ entry: "./module.mjs", extensions: [prismaCloud(), nodeBuild()], state: prismaState() }),
  ```

  Leave the region for the user (`prismaCloud({ region })` or `PRISMA_REGION`); see
  `app-region`.
- `module.mjs`, which provisions the database from the same contract the service uses:

  ```javascript
  import { module } from "@prisma/composer";
  import { postgres } from "@prisma/composer-prisma-cloud/orm";
  import web, { data } from "./dist/service.mjs";

  export default module("<app name>", ({ provision }) => {
    const database = provision(postgres({ name: "database", contract: data, config: "prisma.config.ts" }));
    provision(web, { deps: { db: database } });
  });
  ```

- No workflow when Prisma Builds deploys the repository. Only on the GitHub Actions route, add
  `.github/workflows/prisma-deploy.yml` from [`deploy-on-push.md`](deploy-on-push.md), with
  `module: module.mjs` in the `prisma/cloud-deploy-action` inputs.
- `.prisma/`, `.prisma-composer/` and `.alchemy/` in `.gitignore`.

### The fixes

1. **Move the service into the build.** The root `service.mjs` has no types (TS7016 when
   imported) and is not in `dist/`, so `require("../service.mjs")` fails on Compute with
   `Cannot find module`. Delete it and write `src/service.mts`:

   ```typescript
   import node from "@prisma/composer/node";
   import { compute } from "@prisma/composer-prisma-cloud";
   import { postgres, dataContract } from "@prisma/composer-prisma-cloud/orm";
   import type { Contract } from "./prisma/contract.js";
   import contractJson from "./prisma/contract.json" with { type: "json" };

   export const data = dataContract<Contract>(contractJson);

   export default compute({
     name: "<keep the name the setup wrote>",
     deps: { db: postgres(data) },
     build: node({ module: import.meta.url, dir: ".", entry: "server.js", dependencies: "external" }),
   });
   ```

   In `module.mjs`, import `./dist/service.mjs` instead of `./service.mjs`.
2. **Check `entry`.** The setup guesses it and can be wrong (it wrote `index.js` for an app
   whose `npm start` runs `server.js`); it is the file in `dist/` that `npm start` runs.
3. **`dependencies: "external"`.** `tsc` does not bundle, so the deploy must ship `node_modules`
   packages the entry imports.
4. **Take the client from the service, and run under Composer.**

   ```typescript
   // src/db.ts
   import service from "./service.mjs";
   export const db = service.load().db.client;
   ```

   - `service.load().db.url` is there for a library that needs a connection string.
   - Listen on `service.port()` and `"0.0.0.0"`, not `process.env.PORT`.
   - Outside a Composer run, `service.load()` throws `missing required config param "url"`. So
     `npm start`, a `tsx` dev script and any `Procfile` stop working. Run locally with
     `npm run build && npx prisma dev` (or `npx prisma dev --entry module.mjs`), and make that
     the `dev` script. It starts a
     local Prisma Postgres, applies `migrations/app/`, and prints `dev: ready`. That database is
     empty.
   - A seed script must not import `db.ts`. Keep its own `postgres({ contract, url })` client,
     and seed with `DATABASE_URL="$(npx prisma dev url database)" npx tsx prisma/seed.ts`.
5. **Ship runtime files.** Copy `views/`, `public/` or similar into `dist/` in `build`
   (`tsc && cp -R views public dist/`) and resolve them from `__dirname`. Otherwise every
   rendered page fails with `Failed to lookup view`.
6. **Environment variables.** Pass each variable other than the database and the port as a
   service input, not through `process.env`:

   ```typescript
   // src/service.mts: add to compute({ ... })
   input: type({ sessionSecret: secretString() }), // type from "arktype", secretString from "@prisma/composer/arktype"
   // module.mjs: envSecret from "@prisma/composer-prisma-cloud"
   provision(web, { deps: { db: database }, input: { sessionSecret: envSecret("SESSION_SECRET") } });
   // src/server.ts
   const SESSION_SECRET = service.input().sessionSecret.expose();
   ```

   Add `arktype` as a direct dependency, at the version `@prisma/composer` uses (`npm ls arktype`). The user sets the values with `prisma project env add KEY --role production` and `--role preview` (`project variable add KEY --group ...` on `prisma` 8.0.0-rc.45 or later). Ask the user for values; never invent secrets.

   On Composer 0.40.0 and later there is no `envSecret()`: the root is `appRoot()` from `@prisma/composer`, and it declares the variable: `const sessionSecret = provision(variable.secret({ name: "SESSION_SECRET" }))` (`variable` from `@prisma/composer-prisma-cloud`), then `input: { sessionSecret }`.

Then ask the user before pushing. After the push, `npx prisma service list --branch
prisma-cloud/setup` shows the preview URL.

## Bad

Adding `module.ts`, `service.ts`, the Composer packages and a workflow to an Express app with one
server and one `DATABASE_URL`, only to deploy it.

In a Composer service:

```typescript
export const db = postgres({ contract, url: process.env["DATABASE_URL"]! }); // "-" on Compute
```

## Good

The same Express app, listening on `PORT`, deployed with `npx prisma deploy` and `DATABASE_URL` set with `project variable add`.

In a Composer service:

```typescript
export const db = service.load().db.client;
```

## References

- [`deploy` command](https://www.prisma.io/docs/cli/deploy)
- [Deploy an existing app on Prisma Compute](https://www.prisma.io/docs/guides/compute/deploy-existing-app)
- The synced `prisma-composer-core-concepts` skill
