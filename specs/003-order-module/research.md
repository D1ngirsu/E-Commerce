# Research: Order Module

## Existing repository findings

- `nestjs-ecommerce-api/prisma/schema.prisma` currently defines only `Account` and `ProviderIdentity`; order, product, and category records are not yet present in the running schema.
- `nestjs-ecommerce-api/src/modules/orders/`, `products/`, and `cart/` exist as directories but contain no implementation files.
- `AppModule` currently registers Prisma, Redis, and Auth only. Orders must be explicitly registered.
- `PrismaService` exposes the generated Prisma client; `RedisService` exposes its ioredis client. The application already sets `/api/v1`, global DTO validation, Swagger, and global JWT/role guards.
- `specs/002-products-module/data-model.md` defines embedded product variants and an `orderReferenceCount` updated transactionally with order snapshots. Orders must extend and integrate with that model rather than create another Product schema.
- `RedisService` currently has no inventory key helper or reservation API. The project already uses ioredis, so no additional Redis library is needed.
- The baseline `nestjs-ecommerce-api/.env.example` lacked payment-provider configuration; this design adds secret-free VNPay sandbox and Stripe test placeholders, and Orders setup validates the corresponding runtime values.

## Decisions

### D1. Keep product/variant ownership in Products

**Decision**: Orders reads and updates the shared Product variant inventory representation defined by feature 002. A shared Inventory module owns Redis reservation keys and coordinates Product SKU/stock mutation against active holds; both Orders and Products consume its public API. Orders owns order snapshots and lifecycle, not Product CRUD or a duplicate stock table.

**Rationale**: Product data-model already specifies embedded variants, unique SKUs, stock, sold counts, and the order-reference guard. Duplicating those fields would make concurrent availability ambiguous and violate the module boundary. Having Products and Orders import each other would create a circular dependency, so Inventory is the shared boundary.

**Alternatives considered**:
- Create an Orders-owned inventory collection: rejected because it would become a second source of truth for Product stock.
- Wait for a cart module and accept cart-only checkout: rejected for v1 because the order requirement accepts explicit items and the Cart source directory has no implementation.

### D2. Use per-order reservation records and aggregate per-SKU locked quantity

**Decision**: Atomically maintain `stock:lock:<sku>` as the aggregate quantity reserved for that SKU, plus a unique reservation token/quantity for each order and SKU. The order's persisted expiry is authoritative; individual online holds expire after 900 seconds. A Lua operation settles a reservation by order ID once only. The shared Inventory API also excludes new reservations while a Product SKU/stock mutation holds its mutation gate and rejects that mutation with HTTP 409 if an active reservation exists. Never assign a 900-second TTL to the shared aggregate key.

**Rationale**: A shared SKU key cannot represent independent expirations: expiration or refresh caused by one order could otherwise release another order's stock. The order ledger and idempotency marker allow a recovery worker to settle holds after a Redis or process interruption.

**Alternatives considered**:
- Put a 900-second TTL directly on `stock:lock:<sku>`: rejected because another active order may still own part of the aggregate.
- Rely solely on Redis key-expiry notifications: rejected because a notification is not a durable order/recovery ledger.

### D3. Separate online reservation from committed stock

**Decision**: Both payment methods acquire a short per-order Redis reservation before consuming stock, so a COD transaction cannot consume units held for an online order. Online checkout retains its reservation for 900 seconds and does not decrement Product stock. A valid provider notification commits stock, sold count, and order status atomically in a MongoDB transaction. COD commits stock and confirms the order immediately in a MongoDB transaction, then settles its temporary reservation.

**Rationale**: The order specification distinguishes a temporary hold from a completed purchase and requires COD confirmation at checkout. MongoDB owns committed inventory; Redis only coordinates active holds.

**Alternatives considered**:
- Decrement MongoDB stock during online checkout and restore on timeout: rejected because it conflates temporary holds with completed sales and makes expiry compensation harder.
- Mark COD as PAID: rejected because payment is collected on delivery and must not be represented as already paid.

### D4. Bridge Redis and MongoDB with explicit idempotent settlement

**Decision**: Persist an order/settlement intent before acquiring its Redis hold. Use MongoDB transactions and conditional state transitions for order status, product stock/sold count, and order-reference changes. Increment Product `orderReferenceCount` once in the same transaction that creates an Order and its initial Product snapshots. If checkout aborts and the incomplete Order is removed to satisfy the no-partial-order contract, decrement each affected Product reference count in the same MongoDB transaction as that removal. Treat Redis reserve/settle as a separate idempotent operation with compensation on failed order creation and retryable reconciliation after database commits; compensate acquired holds before returning failure.

**Rationale**: The two stores do not share one transaction. Claiming cross-store ACID would be incorrect; a durable order state machine and unique reservation IDs make retries safe.

**Alternatives considered**:
- Assume Prisma `$transaction()` includes Redis: rejected; it only covers MongoDB operations.
- Silently acknowledge a payment before durable state is committed: rejected because callbacks must not report success for uncommitted order state.

### D5. COD uses CONFIRMED; paid online orders use PAID

**Decision**: Add `CONFIRMED` as the COD accepted/uncollected status. Both `CONFIRMED` and `PAID` may advance to `SHIPPING`, then `DELIVERED`. Valid COD confirmation commits stock at checkout.

**Rationale**: Existing requirements leave COD without a provider callback and otherwise make the specified `PAID -> SHIPPING` path impossible for COD without incorrectly saying payment was collected.

**Alternatives considered**:
- Leave COD PENDING for 15 minutes: rejected because there is no COD payment callback and this would expire an accepted pay-on-delivery order.
- Treat COD as PAID: rejected as financially inaccurate.

### D6. Payment provider secrets and callback verification

**Decision**: Keep provider credentials/signing secrets in validated environment configuration. A provider adapter verifies the original signed callback according to its provider contract before mapping a normalized payment outcome to the order lifecycle. Do not log secrets or unredacted sensitive payloads.

**Rationale**: The repository has no payment integration or credentials yet; signature verification and explicit provider boundaries are required by the source requirements. Stripe verification requires the unmodified request bytes, so enable raw-body capture in the Nest application and use only for callback signature verification.

**Alternatives considered**:
- Trust a client-supplied success flag or unsigned order code: rejected because it allows forged payment outcomes.
- Store provider secrets in feature source: rejected by the project security constitution.
- Verify Stripe against re-serialized parsed JSON: rejected because whitespace/key-order changes invalidate signatures and do not verify the exact signed bytes.

### D7. Paid cancellation restores inventory but does not refund

**Decision**: Administrator cancellation before delivery restores committed stock exactly once. Payment refunds remain a manual external process and are not initiated by Orders.

**Rationale**: The requester confirmed automatic refunds are out of scope. Separating stock correction from payment reversal avoids implying that a gateway refund occurred.

**Alternatives considered**:
- Automatically call payment-provider refund APIs: rejected as outside the requested and confirmed scope.
- Disallow cancellation of paid orders: rejected because the business requirement permits administrator cancellation and requires inventory restoration.

### D8. Align snapshot fields and sales-count semantics across modules

**Decision**: Use `productId`, `sku`, `productName`, `unitPrice`, `quantity`, and `variantAttributes` as the shared embedded OrderItemSnapshot shape. Treat Product `soldCount` as gross committed sales: increment on online payment success or COD confirmation; cancellation restores stock but does not decrement the counter.

**Rationale**: These names match Products' data model and prevent schema drift. The Orders source requirements call for stock restoration on cancellation but do not require reversing sales count.

**Alternatives considered**:
- Keep Orders-specific aliases such as `variantSku` and `attributes`: rejected because the Product snapshot contract uses different names.
- Decrement `soldCount` on cancellation: rejected because it was not specified in the source requirement; the gross-sales choice is now explicit for both modules.

### D9. Use explicit provider acknowledgements

**Decision**: Return VNPay's success acknowledgement `{ "RspCode": "00", "Message": "Confirm Success" }`; return Stripe a 2xx acknowledgement body `{ "received": true }`. Duplicate successful notifications use the same provider-specific acknowledgement and never repeat settlement.

**Rationale**: A generic arbitrary-object response was not a sufficient contract for provider integration.

### D10. Track Cart-originated cleanup durably

**Decision**: Add `checkoutSource` to Orders with `DIRECT` as the default and `CART` as the explicit Cart-origin value. Persist the source and an internal `cartCleanupStatus` on the Order. Only Cart-origin orders set cleanup pending after successful COD/PAID finalization; Orders calls Cart's one-way cleanup API and the existing recovery processor retries pending cleanup after Redis failures.

**Rationale**: Orders accepts explicit item lines that may come from Cart or be entered directly. A persisted source prevents an unrelated direct checkout from removing coincidentally matching Cart fields. Durable pending state prevents Redis failure after an order commit from silently losing the cleanup obligation or making a committed order appear failed.

**Alternatives considered**:
- Clear matching Cart entries for every finalized order: rejected because direct checkouts could remove unrelated Cart contents.
- Delete the whole Cart at online checkout creation: rejected because payment may fail or expire and the customer may edit the Cart while waiting.
- Treat Cart cleanup failure as an order failure: rejected because the MongoDB order is already committed and must not be reported as failed.

## Remaining implementation prerequisite

Before implementing the inventory adapter, confirm that feature 002's Product/variant schema is present or land the compatible schema contract first. The current schema does not yet expose a Product or stock model. Avoid a second inventory source of truth; if the selected embedded-variant representation cannot express conditional stock updates with generated Prisma operations, validate a Prisma-supported atomic MongoDB operation inside the same transaction before coding.
