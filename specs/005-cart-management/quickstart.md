# Cart Validation Quickstart

This guide validates Cart HTTP behavior, Redis hash/TTL semantics, Product hydration, and post-finalization cleanup. It does not install dependencies or create database models.

## Prerequisites

- MongoDB replica set `rs0` and Redis are available through the existing development configuration.
- ProductsModule exposes its current published-variant lookup, and at least one published Product has a SKU and known stock.
- A USER access token is available; use a different token to verify owner isolation.
- CartModule is registered in the API; for order integration, OrdersModule imports CartModule and exposes successful COD/payment finalization.
- Dependencies are installed in `nestjs-ecommerce-api/`.

## Run focused checks

From `nestjs-ecommerce-api/`:

```powershell
npm run build
npm test -- --runInBand src/modules/cart/cart.service.spec.ts
npm run test:e2e -- --runInBand --runTestsByPath test/cart.e2e-spec.ts
```

## API and storage scenarios

1. Send `GET /api/v1/cart` with a USER token for an empty cart. Verify `items: []`, `totalPrice: 0`, and no Redis key created by the read.
2. `POST /api/v1/cart/items` with an existing published `productId`, matching `sku`, and positive integer quantity. Verify the exact quantity is stored in `cart:<userId>` at `<productId>:<sku>` and the key has a 2,592,000-second TTL.
3. Submit the same item with a different positive quantity. Verify HSET-style replacement rather than increment, and verify TTL refresh.
4. Change the Product variant price, then retrieve the cart. Verify the current price/subtotal/total appear and no price is stored in the Redis hash.
5. Try an unpublished/missing Product, a SKU not owned by the Product, malformed quantity, and quantity above stock. Verify the expected rejection and that existing hash fields and TTL do not change.
6. Submit zero and a negative integer quantity, then use `DELETE /cart/items/:productId/:sku`. Verify only the selected field is removed and a missing field removal is idempotent. Verify that removing the last field deletes the key.
7. Clear a non-empty cart with `DELETE /api/v1/cart`. Verify confirmation and that another USER's cart remains unchanged.
8. Add an item, then unpublish/remove the Product, remove the SKU, or reduce stock below the saved quantity. Verify GET marks the line unavailable, omits restricted details, returns zero subtotal for it, excludes it from `totalPrice`, and leaves it removable.
9. Verify GET does not extend TTL. Wait for or simulate expiry and confirm stale carts are reclaimed by Redis.
10. Send concurrent set/remove operations for one field. Verify every operation leaves a valid hash value and matching TTL; malformed stored fields/quantities produce an observable error rather than a false empty-cart response.

## Orders integration scenarios

1. Read the Cart and submit its `sku`/`quantity` lines to Orders with `checkoutSource: "CART"`. Verify Orders revalidates current Product data and inventory rather than trusting Cart prices.
2. Force checkout failure and create an online PENDING order. Verify neither result triggers cart cleanup.
3. Finalize COD successfully and verify matching submitted fields are removed after the committed confirmation.
4. Finalize an online payment successfully and verify cleanup occurs only after PAID is committed; expiry, failed payment, or cancellation leaves the Cart unchanged.
5. Change a cart quantity or add an item after online checkout but before payment success. Verify finalization cleanup removes only unchanged matching fields and preserves the later change.
6. Submit an otherwise identical direct checkout without `checkoutSource: "CART"`. Verify finalization leaves the user's Cart unchanged.
7. Retry the same cleanup after a simulated Redis failure. Verify Orders retains pending cleanup state, the recovery worker retries idempotently, and a committed order is not reported as failed because Cart cleanup failed.

## Redis write-latency measurement

After warming the existing Redis connection and validating the Product once, run 1,000 representative set/replace/remove operations against the Cart service without concurrent benchmark traffic. Measure the Redis mutation and TTL operation, excluding Product/MongoDB validation, HTTP serialization, and client/network time. Verify at least 950 complete in under 5 ms and record runtime, Redis environment, and measurement boundary.

## Expected outcome

- All Cart unit, API, and integration tests pass.
- No Cart field contains price or Product display data.
- Every Cart request is scoped to its JWT owner; Redis/Product errors never become successful empty carts.
- Cart mutation/TTL behavior and order-triggered snapshot cleanup are atomic and retry-safe.

See [cart.openapi.yaml](contracts/cart.openapi.yaml) for request/response shapes and [data-model.md](data-model.md) for hash and cleanup semantics.
