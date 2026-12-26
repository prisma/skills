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
import "dotenv/config";
import postgres from "@prisma/orm-postgres/runtime";
import { contractFromJson } from "@prisma/orm-postgres/static";
import type { Contract } from "./prisma/contract.js";
import contractJson from "./prisma/contract.json";

export const db = postgres({ contract: contractFromJson<Contract>(contractJson), url: process.env["DATABASE_URL"]! });
```

Keep the `dotenv/config` import unless the app already loads `.env` before this file: the Prisma ORM 6 client loaded `.env` itself, and the Prisma 8 client does not.

In a CommonJS `.ts` file, import the JSON without the `with { type: "json" }` attribute the
`prisma-8` skill shows: the attribute fails there with TS2856 and is only valid in `.mts` files.
On Compute, a Composer app replaces this client with `service.load().db.client`; an app deployed without Composer keeps it.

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
| `findUniqueOrThrow`, `findFirstOrThrow` | `.where({...}).firstOrThrow()`, which throws `RUNTIME.NO_ROWS`, not `P2025` |
| `take: n`, `skip: n` | `.limit(n)`, `.offset(n)`, always after an `.orderBy(...)` (see below) |
| `cursor: { id }, skip: 1, take: n` | `.orderBy((m) => m.id.asc()).cursor({ id }).limit(n)`, without the `skip`: `cursor` leaves its own row out. Only for a sort by `id`, in the old direction, or an old query without `orderBy`; for any other sort, see below |
| `cursor: { id }, take: n`, without `skip: 1` | `.where((m) => m.id.gte(id)).orderBy((m) => m.id.asc()).limit(n)` for an ascending sort, `.where((m) => m.id.lte(id)).orderBy((m) => m.id.desc()).limit(n)` for a descending one: the old page began with the cursor's own row, which `cursor` would leave out. For a sort by anything else than `id`, see below |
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
  such as `.toISOString()` on `@db.Date`, `@db.Time` and `@db.Timetz` fields, which now read as strings, and
  change them with the queries.
- **A JSON response changes with a `@db.Date`, `@db.Time` or `@db.Timetz` field.** It holds `"2026-01-02"`, `"10:00:00"` or `"10:00:00+02:00"`. 6/7 sent `"2026-01-02T00:00:00.000Z"` for the date and `"1970-01-01T10:00:00.000Z"` for both times, without the offset. If clients read the old form, convert each value that is not `null`, by its type. `new Date("10:00:00")` is an invalid date, which JSON turns into `null` without an error.

  ```typescript
  const oldDate = (day: string) => new Date(day);
  const oldTime = (time: string) => new Date(`1970-01-01T${time}Z`);
  const oldTimetz = (time: string) => oldTime(time.replace(/(Z|[+-][\d:]+)$/, ""));
  ```

## Queries that compile and behave differently

This file is for `@prisma/orm-postgres` 8.0.1; with another version, the synced `prisma-8` skill wins. Go through both lists for every query you rewrite, and keep the old behavior unless the user wants the new one.

### No error, another result

1. **Order of a limited list.** With `take` or `skip` and no `orderBy`, 6/7 returned rows in primary key order, also for a relation in `include`. Prisma 8 adds no order, so pages repeat or miss rows. Wherever you write `.limit(...)` or `.offset(...)`, keep the old query's `orderBy`, and if it had none, order by the primary key:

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

3. **Error codes.** No error has a `P2002`, `P2025` or other `P` code, so `error.code === "P2002"` compiles and never matches. Search for `P2`, also in `.js` files, and rewrite each check. A unique violation has `sqlState` `"23505"`; `P2025` from `update` or `delete` is the `null` above, from `findUniqueOrThrow` and `findFirstOrThrow` it is the `code` `"RUNTIME.NO_ROWS"` of `firstOrThrow()`, and from `connect` the `code` `"ORM.RELATION_ROW_MISSING"`. `P2003`, a foreign key violation, is `sqlState` `"23503"` or `"23001"`: PostgreSQL 18 uses the second when `onDelete: Restrict` or `onUpdate: Restrict` blocks a delete or update, and `Restrict` is Prisma's default for deleting a row that a required relation points to. Check both.

   A handler that reads `error.meta`, for example to say which value was taken, breaks, because there is no `meta`. Use `error.constraint`, which is the name of the unique index, such as `"User_email_key"`, and not a list of fields.

   ```typescript
   const isDuplicate = (error: unknown) =>
     error instanceof Error && "sqlState" in error && error.sqlState === "23505";
   ```

4. **`Prisma.JsonNull`.** It stored the JSON value `null`. In an optional field, `null` in Prisma 8 stores a database `NULL`, which is what most apps want, but `isNull()` finds only the `NULL`, not the JSON `null` in rows 6/7 wrote. In a required field, `null` compiles and fails with `sqlState` `"23502"`. Where the field is required or the app tells the two apart, keep writing the JSON value:

   ```typescript
   await db.orm.public.User.where({ id }).updateFirst((u, { fns }) => ({
     meta: fns.raw`'null'::jsonb`.returns("pg/jsonb@1"),
   }));
   ```

   `create` takes no callback: create the row with another value, such as `{}`, and run this update in the same transaction.

5. **A `cursor` with a sort other than the primary key.** 6/7 looked up the cursor's row and paged from it in any sort. Prisma 8 compares the values you give it with the sort fields, so `.cursor({ id })` throws `ORM.CURSOR_VALUE_MISSING`, and a cursor on `createdAt` alone loses the rows with the same `createdAt`, without an error. End the sort with the primary key, also on the first page, and give the cursor a value for every sort field:

   ```typescript
   const last = await db.orm.public.User.first({ id: lastId });
   const page = last === null ? [] : await db.orm.public.User
     .orderBy([(u) => u.createdAt.desc(), (u) => u.id.asc()])
     .cursor({ createdAt: last.createdAt, id: last.id })
     .limit(20)
     .all();
   ```

   If the old query had no `skip: 1` and `last` is not `null`, put `last` before a page with one row less.

   Don't use `.cursor(...)` on an optional sort field: on 8.0.1 it leaves out the rows where that field is `null`. Don't use it either on a `@db.Timestamptz(6)` or `@db.Timestamp(6)` sort field, or one without a precision, such as `@db.Timestamptz`, if its values have microseconds: a `Date` holds milliseconds, so the page loses or repeats rows. A plain `DateTime` is not affected. In both cases, page with `.limit(...)` and `.offset(...)` in the same sort. The caller then sends an offset instead of the last id, so tell the user.
6. **A `cursor` whose row was deleted.** 6/7 returned an empty page. Prisma 8 returns the rows after the cursor's values, also with the `gte` or `lte` from the table, which most apps want. If the app relies on the empty page, look the row up first.
7. **Transaction time limit.** 6/7 ended an interactive transaction after 5 seconds. Prisma 8 has no limit. Pass the old `timeout`, or the old default: `db.transaction(async (tx) => { ... }, { timeout: 5000 })`. For every transaction, set `transactionOptions: { timeout: 5000 }` in `postgres({ ... })`.
8. **`_sum` of a `BigInt` field.** It was a `bigint`. `sum` gives a `number`, and throws when the total is too large for one. Use `.aggregate((a) => ({ total: a.sumBigInt("big") }))`.

### The query now fails

1. **Negative `take`.** It read from the end. `.limit(-10)` throws `ORM.ARGUMENT_INVALID`. Reverse every sort of the old query, then the rows. For a query sorted by `id` ascending, or not at all:

   ```typescript
   const last = await db.orm.public.User.orderBy((u) => u.id.desc()).limit(10).all();
   last.reverse();
   ```

2. **A fraction or `NaN` for an `Int` field, `take` or `skip`.** 6/7 cut a fraction to an integer, and read `NaN` for an optional `Int` field as `null`, in a filter and in an update. Prisma 8 fails. Check a number from a request with `Number.isInteger(value)` before the query. To clear the field, pass `null`. To keep the cut, cut only a value that is there, because `Math.trunc(null)` is 0: `value == null ? value : Math.trunc(value)`.
3. **An ISO string for a `DateTime` field, or a number or string for a `Decimal` field.** They take a `Date` and a `BigNumber`, and anything else throws `RUNTIME.ENCODE_FAILED`. TypeScript reports it only where the value is typed, not for a request body typed `any`. A `@db.Date`, `@db.Time` or `@db.Timetz` field takes a string, such as `"2026-09-14"`. Convert only a value that is there, and pass `null` and `undefined` on: `new Date(null)` is 1 January 1970, without an error.

   ```typescript
   import { BigNumber } from "@prisma/orm-postgres/runtime";

   await db.orm.public.User.create({
     email,
     createdAt: body.createdAt == null ? body.createdAt : new Date(body.createdAt),
     balance: body.balance == null ? body.balance : new BigNumber(body.balance),
   });
   ```

4. **A filter or paging value that is `undefined`.** 6/7 left that field out of the filter. Prisma 8 throws `ORM.ARGUMENT_INVALID`, and TypeScript reports it only where the type shows `undefined`. Stop before the query when a required value is missing. Put an optional filter in `.with(...)`:

   ```typescript
   const users = await db.orm.public.User
     .with((q) => role !== undefined && q.where({ role }))
     .orderBy((u) => u.id.asc())
     .all();
   ```

   Never put a required value in `.with(...)` or spread it in, as in `{ ...(id && { id }) }`: when it is missing, the query reaches more rows, and nothing reports it. In the data of a write, `undefined` still leaves the field out.

   `undefined` for `take`, `skip` or `cursor` meant "not given" in 6/7. `.limit(undefined)`, `.offset(undefined)` and `.cursor({ id: undefined })` throw, so put optional paging in `.with(...)` too:

   ```typescript
   const page = await db.orm.public.User
     .orderBy((u) => u.id.asc())
     .with((q) => lastId !== undefined && q.cursor({ id: lastId }))
     .with((q) => take !== undefined && q.limit(take))
     .all();
   ```

   See [Optional filters](https://www.prisma.io/docs/orm/fundamentals/optional-filters).

### Check request bodies before a query

On PostgreSQL, 8.0.1 does not yet refuse a value of the wrong type at run time. A number, boolean or object passed for a `String` field is stored as text, and `"1"` is accepted for an `Int`, where 6/7 threw. The types catch this only where the value is typed. Check each request body with the validator the app already uses before its values reach a query. Without a validator, a check of the type each field needs is enough; don't rebuild the input rules of 6/7.

A request body could also reach 6/7 as an operator object, such as `{ "increment": 1 }` or `{ "set": 5 }`. Refuse these, unless the app's own code or documentation uses them, and tell the user that they are now refused.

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
