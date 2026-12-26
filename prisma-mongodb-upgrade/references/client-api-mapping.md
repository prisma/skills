# client-api-mapping

How v6 Prisma Client calls map to Prisma 8's Mongo client — names map, parity does not.

## Priority

CRITICAL

## Why It Matters

The v6 and Prisma 8 client APIs look superficially similar, but none of the v6 MongoDB raw
methods exist under their old names, aggregation moved to a different lane entirely, and
transactions go through the driver rather than a Prisma method. Assuming parity produces
code that does not compile — or, in the transactions case, code that silently loses
atomicity.

## The mapping

| v6 call | Prisma 8 equivalent | Notes |
|---------|------------------------|-------|
| `prisma.user.findMany(...)` | `db.orm.users.where({ ... }).all()` | Chained API; collection-name keys (see `schema-contract-mapping.md`) |
| `prisma.user.findFirst(...)` | `db.orm.users.where({ ... }).first()` | `.where(...)` takes a plain equality object, not `{ equals: ... }` |
| `findUniqueOrThrow` / `findFirstOrThrow` | `.where({ ... }).firstOrThrow()` | Throws `RUNTIME.NO_ROWS`, not `P2025` |
| `take` / `skip` | `.limit(n)` / `.offset(n)` | Always after an `.orderBy(...)`; see below |
| `create` / `upsert` | Same names on `db.orm.<collection>` | `upsert` needs a `.where(...)` first |
| `update` / `delete` | `updateFirst` / `deleteFirst` (named `update` / `delete` before 8.0.0-rc.29) | Need a `.where(...)` first; return `null` when no document matches; see below |
| `updateMany` / `deleteMany` | `updateAll` / `deleteAll` | |
| `prisma.user.aggregate(...)`, `groupBy(...)` | **No ORM equivalent.** Build a plan with `db.query.from(...).group(...).build()` and run it with `(await db.runtime()).query(plan)` | Group totals come from `acc` in `@prisma/orm-mongo/query-builder` |
| `<model>.findRaw(...)`, `<model>.aggregateRaw(...)` ([v6 docs](https://www.prisma.io/docs/orm/v6/prisma-client/using-raw-sql/raw-queries#findraw)) | `db.raw.collection('<name>').aggregate([...]).build()`, or `db.query.rawCommand(...)` | Run the plan with `(await db.runtime()).query(plan)` |
| `$runCommandRaw(...)` ([v6 docs](https://www.prisma.io/docs/orm/v6/prisma-client/using-raw-sql/raw-queries#runcommandraw)) | **No Prisma equivalent.** Create a `MongoClient`, pass it to the `mongo(...)` binding as `mongoClient`, and call `mongoClient.db(...).command(...)` | `db.raw` is collection-scoped; database-level commands go through the driver |
| `$transaction(...)` — works on v6 with a replica set ([v6 docs](https://www.prisma.io/docs/orm/v6/overview/databases/mongodb#replica-set-configuration)) | **No Prisma method yet.** Use `mongodb` driver sessions (`client.startSession()` / `session.withTransaction(...)`) on a replica set | Pass `{ session }` to every operation; an operation without it runs outside the transaction |
| `$connect` / `$disconnect` | Connects lazily on first use; `db.close()` disconnects | |

**ObjectId filters in the pipeline builder:** `.match((f) => f.authorId.eq(authorId))` sends
the id as a plain string and matches nothing. Filter ObjectId fields through the ORM client
(`db.orm.posts.where({ authorId })`), or use `db.query.rawCommand(...)` with a real
`ObjectId`.

## Queries that compile and behave differently

Measured on `@prisma/orm-mongo` 8.0.1-ea.0. Go through both lists for every query you rewrite, and keep the old behavior unless the user wants the new one.

### No error, another result

1. **Order of a limited list.** With `take` or `skip` and no `orderBy`, v6 returned documents in `_id` order, also for a relation in `include`. Prisma 8 adds no order, so pages repeat or miss documents. Wherever you write `.limit(...)` or `.offset(...)`, keep the old query's `orderBy`, and if it had none, order by `id`. `.include(...)` takes only the relation name, so read a limited related list with its own query:

   ```typescript
   const page = await db.orm.users.orderBy({ id: 1 }).offset(20).limit(10).all();
   const posts = await db.orm.posts.where({ authorId: id }).orderBy({ id: 1 }).limit(5).all();
   ```

2. **`update` and `delete` of a missing document.** v6 threw `P2025`. `updateFirst` and `deleteFirst` return `null`. Check every result, also where the old code ignored it, and throw what the caller handles. A driver `updateOne` or `deleteOne` in `session.withTransaction(...)` gives no error either: check `matchedCount` or `deletedCount` and throw, or the transaction commits.

   ```typescript
   const user = await db.orm.users.where({ id }).updateFirst({ name });
   if (user === null) throw new Error("User not found");
   ```

3. **Error codes.** No error has a `P2002`, `P2025` or other `P` code, so `error.code === "P2002"` compiles and never matches. Search for `P2`, also in `.js` files, and rewrite each check. A unique violation has the server's `code`, the number `11000`; `P2025` from `update` or `delete` is the `null` above, and from `findUniqueOrThrow` or `findFirstOrThrow` it is the `code` `"RUNTIME.NO_ROWS"` of `firstOrThrow()`. A handler that reads `error.meta.target` to say which value was taken throws, because there is no `meta`. Use `error.keyPattern`, an object whose keys are the fields of the unique index, such as `{ email: 1 }`. A malformed id, `P2023` in v6, is the `code` `"RUNTIME.ENCODE_FAILED"`. While call sites move one at a time, code that handles errors from both clients keeps the old checks beside the new ones until the last call site has moved.

   ```typescript
   const isDuplicate = (error: unknown) =>
     error instanceof Error && "code" in error && error.code === 11000;
   ```

### The query now fails

1. **Negative `take`.** It read from the end. `.limit(-10)` throws `ORM.ARGUMENT_INVALID`. Reverse every sort of the old query, then the documents. For a query sorted by `id` ascending, or not at all:

   ```typescript
   const last = await db.orm.users.orderBy({ id: -1 }).limit(10).all();
   last.reverse();
   ```

2. **`take: 0`.** It returned no documents. `.limit(0)` throws `ORM.ARGUMENT_INVALID`. Skip the query and use `[]`.
3. **A fraction or `NaN` for an `Int` field or `take`.** v6 cut a fraction to an integer, and read `NaN` for an optional `Int` field as `null`, in a filter and in an update. Prisma 8 fails. Check a number from a request with `Number.isInteger(value)` before the query. To clear the field, pass `null`. To keep the cut, cut only a value that is there, because `Math.trunc(null)` is 0: `value == null ? value : Math.trunc(value)`.
4. **An ISO string for a `DateTime` field.** It takes a `Date`. A string throws `RUNTIME.ENCODE_FAILED`, and TypeScript reports it only where the value is typed, not for a request body typed `any`. Convert only a value that is there, and pass `null` and `undefined` on, because `new Date(null)` is 1 January 1970, without an error: `value == null ? value : new Date(value)`.
5. **A filter value that is `undefined`.** v6 left that field out of the filter. Prisma 8 throws `ORM.ARGUMENT_INVALID`, and TypeScript reports it only where the type shows `undefined`. Stop before the query when a required value is missing. Put an optional filter in `.with(...)`:

   ```typescript
   const users = await db.orm.users
     .with((q) => email !== undefined && q.where({ email }))
     .orderBy({ id: 1 })
     .all();
   ```

   Never put a required value in `.with(...)` or spread it in, as in `{ ...(id && { id }) }`: when it is missing, the query reaches more documents, and nothing reports it. In the data of a write, `undefined` still leaves the field out. See [Optional filters](https://www.prisma.io/docs/orm/fundamentals/optional-filters#mongodb).

## Bad

```typescript
// Assuming v6 names exist in Prisma 8:
await db.users.$runCommandRaw({ collStats: 'users' }); // no such method
await db.transaction(async (tx) => { ... });          // no such method on the MongoDB client
```

## Good

```typescript
import { acc } from '@prisma/orm-mongo/query-builder';

// Aggregation through the typed pipeline builder:
const plan = db.query
  .from('users')
  .group((f) => ({ _id: f.role, n: acc.count() }))
  .build();
const byRole = await (await db.runtime()).query(plan).toArray();

// Database-level commands through the MongoClient shared with the binding:
await mongoClient.db('my-app-db').command({ ping: 1 });

// Multi-document atomicity through a driver session:
const session = mongoClient.startSession();
try {
  await session.withTransaction(async () => {
    // ...writes, each with { session }...
  });
} finally {
  await session.endSession();
}
```

## References

- [Prisma ORM 6 to 8 (MongoDB) guide, step 3](https://www.prisma.io/docs/guides/upgrade-prisma-orm/mongodb#3-port-client-calls)
- [Prisma 8 transactions on MongoDB](https://www.prisma.io/docs/orm/fundamentals/transactions#transactions-on-mongodb)
- [v6 MongoDB raw queries](https://www.prisma.io/docs/orm/v6/prisma-client/using-raw-sql/raw-queries#raw-queries-with-mongodb)
- The `prisma-8` skill's `references/queries-mongo.md` — authoritative for the Prisma 8 side
