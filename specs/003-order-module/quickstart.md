# Order Module Quickstart Validation

This guide validates the Order API contract, persistence, inventory behavior, and payment lifecycle. It is a test guide, not an implementation recipe.

## Prerequisites

- MongoDB is running as replica set `rs0`; Redis is reachable using the repository's configured environment.
- The shared Product/variant model from `specs/002-products-module/data-model.md` is available with at least one SKU and known stock.
- For Cart integration scenarios, CartModule from `specs/005-cart-management/` is available and the checkout request can explicitly set `checkoutSource: "CART"`.
- Runtime configuration includes the existing auth settings and provider-specific VNPay/Stripe test credentials and signing secrets. Never use production secrets in local tests.
- Dependencies are installed in `nestjs-ecommerce-api/`.

## Run existing project checks

From `nestjs-ecommerce-api/`:

```powershell
npm run build
npm test -- --runInBand
npm run test:e2e -- --runInBand
```

## Acceptance scenarios

1. Create a USER token and submit a direct COD checkout using a valid SKU without `checkoutSource`. Expect `checkoutSource=DIRECT`, a `CONFIRMED` order, committed stock, immutable item/address snapshots, no payment URL, and no Cart cleanup.
2. Submit a Cart-origin COD checkout using `checkoutSource=CART`. Expect a `CONFIRMED` order and Cart cleanup only after the stock/order transaction commits.
3. Submit an online Cart-origin checkout for a SKU with enough stock. Expect a `PENDING` order, a provider payment URL, and an independently expiring reservation; the Cart remains until successful payment finalization.
4. Race more checkouts for a finite SKU quantity than the available amount. Verify accepted quantities never exceed stock, insufficient-stock requests return HTTP 400, and failed multi-item checkouts leave no partial order/reservations or stale `orderReferenceCount` increments.
5. While an online reservation is active, attempt an administrator SKU/stock edit. Verify it returns HTTP 409 and cannot race another reservation.
6. Deliver a valid provider success notification for a Cart-origin order. Verify the order becomes `PAID`, stock/sold/reference counts change once, and Cart cleanup becomes complete after its cleanup operation succeeds.
7. Simulate Redis failure after COD/PAID commit. Verify the order remains successful, `cartCleanupStatus` stays pending, the recovery worker retries, and a successful retry marks cleanup complete.
8. Change or add Cart fields after online checkout but before payment success. Verify cleanup preserves newer/changed fields.
9. Deliver an invalid-signature or amount-mismatch notification. Verify the order and Product inventory are unchanged and the provider response follows its documented failure acknowledgement.
10. Expire one of two orders holding the same SKU. Verify only the expired order's quantity is released; then retry expiry processing and confirm it has no additional effect.
11. Read customer history and order detail using two customer identities. Verify history is owner-scoped, newest-first, and paginated; a cross-owner request reveals no order data.
12. Advance a PAID and a COD CONFIRMED order to SHIPPING and DELIVERED as ADMIN. Verify history entries; reject invalid/backward transitions.
13. Cancel an eligible committed order as ADMIN. Verify stock is restored once, `soldCount` remains the gross committed count, and no provider refund call is made.
14. Run 100 representative COD/online checkout trials and verify at least 95 return the persisted order/payment URL within two minutes, excluding time on provider-hosted pages.

## Expected outcome

- All contract, service, integration, and e2e scenarios pass.
- No concurrency run commits more units than available.
- Retry and failure scenarios do not produce duplicate stock changes or false success responses.
- Provider secrets and sensitive callback fields do not appear in logs or API responses.

See [orders.openapi.yaml](contracts/orders.openapi.yaml) for routes and [data-model.md](data-model.md) for states and settlement semantics.
