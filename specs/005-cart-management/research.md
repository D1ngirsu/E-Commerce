# Research: Cart Management

## Existing repository findings

- `nestjs-ecommerce-api/src/infrastructure/redis/redis.service.ts` owns one ioredis client and exposes it through `getClient()`; `RedisModule` is global and exported.
- `AppModule` currently registers Redis and Auth; CartModule must be added without disturbing existing registrations.
- The project uses NestJS 11, TypeScript 5.7, Prisma 6.19, ioredis 6, class-validator, Swagger, Jest, and Supertest.
- The Cart requirements prescribe `cart:<userId>` as a Redis hash, `<productId>:<sku>` fields, quantity-only values, and a 30-day TTL refreshed on item changes.
- Products feature 002 owns published-product visibility, variant SKUs, current price, and stock. It forbids Cart from directly reading its Redis or cache keys.
- Orders feature 003 accepts explicit SKU/quantity lines, revalidates stock and prices, owns order finalization, and allows cart cleanup only after successful finalization.
- Orders feature 003 persists an explicit checkout source and retryable cleanup state. Use its one-way Orders-to-Cart cleanup API only after finalization; Cart never calls Orders or owns checkout.
- Cart state has no Prisma entity and no checkout reservation ownership. Orders' Inventory module remains the authority for active holds and final stock commitment.

## Decisions

### D1. Keep the Redis hash as the sole persisted Cart state

**Decision**: Store each positive quantity as a decimal string at `cart:<userId>` / `<productId>:<sku>`. Do not store price, name, image, publication state, or other Product snapshots in Redis. Do not add a MongoDB Cart model.

**Rationale**: This preserves the business requirements and avoids stale prices or duplicate durable Cart state.

**Alternatives considered**:
- Persist Cart documents in MongoDB: rejected because abandoned carts would create durable data and violate the required Redis-only design.
- Store price with quantity: rejected because current prices must be read from Products and prices are not trusted as Cart state.

### D2. Hydrate from Products in a batched internal read

**Decision**: Cart calls a narrow ProductsModule service contract that accepts unique Product IDs/SKUs and returns current data only for published Products. Cart computes line and cart totals from returned current prices. Missing, unpublished, removed-SKU, or insufficient-stock entries remain in the hash and are returned as unavailable without exposing unpublished details or adding to totals.

**Rationale**: Products owns visibility and Product data; preserving unavailable entries lets users remove them rather than silently losing cart contents. A batch lookup avoids one database round trip per variant.

**Alternatives considered**:
- Trust data cached in the hash: rejected because price and Product state can change after addition.
- Silently drop stale fields during GET: rejected because reads should not mutate the user's cart or conceal why an item disappeared.
- Let Cart inspect Products' collections or Redis caches directly: rejected because it bypasses the module boundary.

### D3. Validate stock when setting a positive quantity; Orders remains authoritative

**Decision**: Before a positive HSET, confirm that the Product is published, the SKU belongs to it, and current committed Product stock is at least the requested quantity. Return HTTP 400 for insufficient stock and leave the existing hash value untouched. Do not reserve inventory or inspect stock-lock keys; Orders revalidates and reserves at checkout.

**Rationale**: This matches the supplied requirement and preserves Inventory ownership in feature 003. A cart is an intention, not a stock hold.

**Alternatives considered**:
- Reserve stock on Cart add: rejected because Cart must not own reservations and would block other customers before checkout.
- Treat the Cart check as a checkout guarantee: rejected because inventory can change after the check.

### D4. Make field mutation and TTL handling atomic

**Decision**: Use one Redis atomic operation for setting/removing a field and refreshing the 30-day TTL; delete the key when its hash becomes empty. A Cart read does not extend TTL. A successful item mutation that leaves entries refreshes TTL; a no-op removal of an absent field is idempotent and need not extend TTL.

**Rationale**: Separate HSET/HDEL and EXPIRE calls can leave a changed cart without its required lifetime if a command fails or requests race.

**Alternatives considered**:
- Refresh TTL during GET: rejected because passive reads would keep abandoned carts alive indefinitely, contrary to activity-based expiry.
- Apply EXPIRE as a separate best-effort command: rejected because it can produce a cart with no intended TTL.

### D5. Preserve edits made after order submission

**Decision**: Export an internal `removeOrderedItems(userId, orderItems)` operation. After finalization, it atomically removes a field only if its current quantity still equals the matching order snapshot's quantity. It deletes an empty hash, otherwise refreshes the 30-day TTL. Repeating the operation is safe. Full user-requested `DELETE /cart` still removes the entire key.

**Rationale**: Orders only receives submitted SKU/quantity lines and finalizes COD immediately or online payment later. A customer may change the Cart while an online order is pending; unconditional DEL at payment time could erase those newer changes.

**Alternatives considered**:
- Delete the whole hash on every successful order: rejected because a later Cart edit could be lost while payment is pending.
- Store a Cart version field: rejected because it changes the required Redis hash contents and is unnecessary for per-item quantity comparison.
- Have Cart create or finalize Orders: rejected because Orders owns checkout and this would create a circular module dependency.

### D6. Surface invalid stored data and service failures

**Decision**: Reject malformed hash fields or non-positive/non-integer stored quantities as an observable Cart integrity error; do not parse them into a price or quietly return an empty Cart. Propagate Redis/Product lookup failures through the existing exception handling and structured logging.

**Rationale**: Silent filtering can hide corrupted Cart data and falsely report successful reads or mutations.

**Alternatives considered**:
- Treat Redis/Product failure as an empty Cart: rejected because it can cause data loss and misleading checkout behavior.
- Delete corrupt fields during read: rejected because a read must not silently mutate Cart state.

## Remaining integration prerequisite

Before release, ProductsModule must export its internal current-variant lookup to CartModule, and OrdersModule must import CartModule and invoke `removeOrderedItems` only after a committed COD confirmation or verified online payment. Redis cleanup failure after an order commit must be logged and must not turn the committed order into a checkout failure.
