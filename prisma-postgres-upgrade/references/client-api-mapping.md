# client-api-mapping

Create the Prisma 8 client, map each Prisma ORM 6 or 7 call to it, and keep the old behavior where the same query now gives another result.

## Priority

CRITICAL

## Why It Matters

The Prisma 8 client chains calls instead of taking one options object, and a schema read
through `prisma7Schema(...)` changes a few lookups and types. Some of these compile and then
fail at runtime or write wrong data.

## The client

One client for the app and the seed script, reading the same `DATABASE_URL` as before:

```typescript
// src/db.ts
import postgres from "@prisma/orm-postgres/runtime";
import { contractFromJson } from "@prisma/orm-postgres/static";
import type { Contract } from "./prisma/contract.js";
import contractJson from "./prisma/contract.json";

export const db = postgres({ contract: contractFromJson<Contract>(contractJson), url: process.env["DATABASE_URL"]! });
```

In a CommonJS `.ts` file, import the JSON without the `with { type: "json" }` attribute the
`prisma-8` skill shows: the attribute fails there with TS2856 and is only valid in `.mts` files.
On Compute, `prisma-compute` replaces this client with `service.load().db.client`.

## Old call to new call

Queries start at `db.orm.public.<Model>`. For anything not listed here, follow the synced
`prisma-8` skill (`references/queries.md`, `references/runtime.md`).

| Prisma ORM 6 / 7 | Prisma 8 |
|------------------|----------|
| `findMany({ where, orderBy })` | `.where({...}).orderBy((m) => m.field.asc()).all()` |
| `include: { _count: { select: { posts: true } } }` | `.include("posts", (p) => p.count())`; the number is `row.posts`, not `row._count.posts` |
| `orderBy: { votes: { _count: "desc" } }` | `.orderBy((p) => p.votes.count().desc())` |
| `findUnique({ where: { id } })` | `.first({ id })` |
| `findUnique` on an `@unique` or `@@unique` field | `.where({...}).first()` |
| `take: n`, `skip: n` | `.limit(n)`, `.offset(n)`, always after an `.orderBy(...)` (see below) |
| `cursor: { id }, skip: 1, take: n` | `.orderBy((m) => m.id.asc()).cursor({ id }).limit(n)`, without the `skip`: `cursor` leaves its own row out. An old query without `skip: 1` returned that row too |
| `update({ where, data })` | `.where({...}).updateFirst({...})`: `null` when no row matches, no error (see below) |
| `delete({ where })` | `.where({...}).deleteFirst()`: `null` when no row matches, no error (see below) |
| `create({ data: { ..., votes: { create: {...} } } })` | `.create({ ..., votes: (v) => v.create([{...}]) })` |
| `deleteMany({ where })` then `.count` | `.where({...}).deleteAndCount()` |
| `deleteMany()` with no filter (seeds, tests) | `.where((m) => m.id.isNotNull()).deleteAll()`: writes need a filter |
| `createMany({ data: [...] })` | `.createAll([...])` |
| `count({ where })` | `.where({...}).aggregate((a) => ({ total: a.count() }))` |
| `Object.values(PostStatus)` from `@prisma/client` | `db.nativeEnums.public.PostStatus.values` |
| ``$queryRaw`SELECT 1` `` (health checks) | ``db.execute(db.raw.sql`SELECT 1`.affectedCount().build())`` |

What has no Prisma 8 form yet, such as `increment` in an update, is listed in
[Coming from Prisma ORM 7](https://www.prisma.io/docs/orm/coming-from-prisma-orm-7#queries).

## Lookups, enums and templates

- **Unique lookups use `.first(...)` or `.where(...).first()`.** A 6/7 `@unique` or `@@unique`
  becomes a unique index, which `whereUnique` does not accept, so do not reach for it.
- **Enums are under `db.nativeEnums`**, not `db.enums`. The values are the same strings.
- **Templates and other code `tsc` does not check still read the old shapes.** Search views
  (`.ejs`, `.hbs`, `.pug`) and plain `.js` files for `_count.`, enum imports, and date methods
  such as `.toISOString()` on `@db.Date` and `@db.Time` fields, which now read as strings, and
  change them with the queries.

## Queries that compile and behave differently

Measured on `@prisma/orm-postgres` 8.0.1. Go through both lists for every query you rewrite, and keep the old behavior unless the user wants the new one.

### No error, another result

1. **Order of a limited list.** With `take` or `skip` and no `orderBy`, 6/7 returned rows in primary key order, also for a relation in `include`. Prisma 8 adds no order, so pages repeat or miss rows. Order by the primary key wherever you write `.limit(...)` or `.offset(...)`:

   ```typescript
   const page = await db.orm.public.User.orderBy((u) => u.id.asc()).offset(20).limit(10).all();
   const user = await db.orm.public.User
     .include("posts", (p) => p.orderBy((x) => x.id.asc()).limit(5))
     .first({ id });
   ```

2. **`update` and `delete` of a missing row.** 6/7 threw `P2025`, which also rolled back the transaction around it. `updateFirst` and `deleteFirst` return `null`, and the transaction commits. Check every result, also where the old code ignored it, and throw what the caller handles:

   ```typescript
   await db.transaction(async (tx) => {
     await tx.orm.public.Post.create({ title, authorId: id });
     const user = await tx.orm.public.User.where({ id }).updateFirst({ name });
     if (user === null) throw new Error("User not found"); // rolls the post back
   });
   ```

3. **Error codes.** No error has a `P2002`, `P2025` or other `P` code, so `error.code === "P2002"` compiles and never matches. Search for `P2`, also in `.js` files, and rewrite each check. A unique violation has `sqlState` `"23505"`; `P2025` from `update` or `delete` is the `null` above, and from `connect` it is the `code` `"ORM.RELATION_ROW_MISSING"`.

   ```typescript
   const isDuplicate = (error: unknown) =>
     error instanceof Error && "sqlState" in error && error.sqlState === "23505";
   ```

4. **`Prisma.JsonNull`.** It stored the JSON value `null`. `null` in Prisma 8 stores a database `NULL`, which is what most apps want, but `isNull()` finds only the `NULL`, not the JSON `null` in rows 6/7 wrote. Where the app tells the two apart, keep writing the JSON value:

   ```typescript
   await db.orm.public.User.where({ id }).updateFirst((u, { fns }) => ({
     meta: fns.raw`'null'::jsonb`.returns("pg/jsonb@1"),
   }));
   ```

5. **A `cursor` whose row was deleted.** 6/7 returned an empty page. Prisma 8 returns the rows after the cursor's values, which most apps want. If the app relies on the empty page, look the row up first.
6. **Transaction time limit.** 6/7 ended an interactive transaction after 5 seconds. Prisma 8 has no limit. Pass the old `timeout`, or the old default: `db.transaction(async (tx) => { ... }, { timeout: 5000 })`. For every transaction, set `transactionOptions: { timeout: 5000 }` in `postgres({ ... })`.
7. **`_sum` of a `BigInt` field.** It was a `bigint`. `sum` gives a `number`, and throws when the total is too large for one. Use `.aggregate((a) => ({ total: a.sumBigInt("big") }))`.

### The query now fails

1. **Negative `take`.** It read from the end. `.limit(-10)` throws `ORM.ARGUMENT_INVALID`. Reverse the order, then the rows:

   ```typescript
   const last = await db.orm.public.User.orderBy((u) => u.id.desc()).limit(10).all();
   last.reverse();
   ```

2. **A fraction or `NaN` for an `Int` field, `take` or `skip`.** 6/7 cut a fraction to an integer, and read `NaN` for an optional `Int` field as `null`, in a filter and in an update. Prisma 8 fails. Check numbers from a request with `Number.isInteger(value)` before the query. To keep the cut, pass `Math.trunc(value)`; to clear the field, pass `null`.
3. **An ISO string for a `DateTime` field, or a number or string for a `Decimal` field.** They take a `Date` and a `BigNumber`, and anything else throws `RUNTIME.ENCODE_FAILED`. TypeScript reports it only where the value is typed, not for a request body typed `any`. A `@db.Date` or `@db.Time` field takes a string, such as `"2026-09-14"`.

   ```typescript
   import { BigNumber } from "@prisma/orm-postgres/runtime";

   await db.orm.public.User.create({ email, createdAt: new Date(body.createdAt), balance: new BigNumber(body.balance) });
   ```

### Check request bodies before a query

On PostgreSQL, 8.0.1 does not yet refuse a value of the wrong type at run time. A number, boolean or object passed for a `String` field is stored as text, and `"1"` is accepted for an `Int`, where 6/7 threw. The types catch this only where the value is typed. Check each request body with the validator the app already uses before its values reach a query.

### Versions before 8.0.1

Follow the synced `prisma-8` skill where it differs from this file. Before 8.0.0-rc.29, `updateFirst` and `deleteFirst` are named `update` and `delete`, and a `Decimal` field takes text. Before 8.0.0-rc.22, a `DateTime` field reads as a string in UTC without an offset, so `.toISOString()` on it throws. Before 8.0.0-rc.21, the database fills `@default(now())`, in its own time zone: if `SHOW timezone` is not `UTC`, new rows store another time than before, so tell the user and let them decide. From these versions on, `DateTime` reads as a `Date` and the client writes the current time in UTC, as in 6/7.

## Bad

```text
const board = await db.orm.public.Board.whereUnique({ slug }).first(); // does not compile
<%= post._count.votes %> <!-- an .ejs view tsc never checks: undefined after the rewrite -->
```

## Good

```typescript
const board = await db.orm.public.Board.where({ slug }).first();
const post = await db.orm.public.Post.include("votes", (v) => v.count()).first({ id }); // post.votes
```

## References

- [Guide, step 5](https://www.prisma.io/docs/guides/upgrade-prisma-orm/postgresql#5-rewrite-your-queries)
- The synced `prisma-8` skill, authoritative for the installed client
