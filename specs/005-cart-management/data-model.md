# Data Model: Cart Management

Cart is ephemeral Redis state. It has no Prisma model, MongoDB collection, stored product details, or stored prices.

## Redis Cart hash

| Component | Representation | Rules |
|---|---|---|
| Key | `cart:<userId>` | User ID comes from the authenticated account; one hash per user |
| Field | `<productId>:<sku>` | Product ID is followed by the first separator colon; the remainder is the SKU |
| Value | decimal string | Positive integer quantity only |
| TTL | 2,592,000 seconds | Set/refreshed on successful item mutation; GET does not refresh it |

`productId` values are the Product IDs defined by feature 002. Decoding splits on the first colon only so a SKU may retain additional colons if its Product contract permits them. Malformed fields and non-positive/non-integer quantities are integrity errors; reads do not silently delete corrupted data.

### Invariants

1. A Redis hash contains only product/SKU fields and quantity values; it never contains prices or Product snapshots.
2. A positive-quantity update replaces the exact field value; it does not increment it.
3. Quantity zero or less removes the target field and is never stored.
4. An empty hash is deleted rather than kept with a TTL.
5. A GET is read-only and does not renew the TTL.
6. Cart state is scoped to the authenticated user and cannot be selected by a request parameter.
7. Cart stock checks are advisory; Orders owns active reservations and performs authoritative checkout validation.

## CartView (response projection; not persisted)

Each GET or successful item mutation returns the hydrated view:

| Field | Type | Rules |
|---|---|---|
| items | CartViewItem[] | One entry per valid hash field |
| totalPrice | number | Sum of available item subtotals only; zero for an empty/unavailable cart |

### CartViewItem

| Field | Type | Rules |
|---|---|---|
| productId | string | Product ID represented by the Redis field |
| sku | string | Variant SKU represented by the Redis field |
| quantity | integer | Positive stored quantity |
| available | boolean | True only if published Product, matching variant, and sufficient current committed stock are present |
| productName | string or null | Current Product name if available; null for an unavailable/unpublished Product |
| image | string or null | Variant image when present, otherwise the first Product image; null when unavailable |
| variantAttributes | object or null | Current variant attributes if available; null when unavailable |
| unitPrice | number or null | Current Product variant price if available; null when unavailable |
| subTotal | number | Current unit price × quantity when available; zero when unavailable |

The Products lookup must not disclose fields of unpublished or removed products. The monetary unit and numeric representation match the Products API. Product prices are fetched for every Cart read and are never restored from a prior Cart response.

## Product lookup contract

CartModule uses an exported ProductsModule internal method to batch-resolve unique Product IDs/SKUs. The result indicates whether a Product is published, whether the SKU exists, and (only when visible) the current name, images, variant attributes, price, and committed stock. Cart performs no direct Prisma query, collection access, Product-cache access, or stock-lock access.

## Order-triggered Cart cleanup

Only Orders whose persisted `checkoutSource` is `CART` are eligible for cleanup; omitted source defaults to `DIRECT`. After finalization, Orders passes its order item snapshots (`productId`, `sku`, and `quantity`) to Cart's internal `removeOrderedItems(userId, items)` method. For each item, the method deletes the Redis field only when its current quantity equals the order's submitted quantity. Changed/new fields are preserved. The operation and TTL update are atomic and idempotent; if no fields remain, the key is deleted. Orders persists cleanup as pending before invoking the method, marks it complete after success, and retries pending cleanup through its recovery worker. Direct, pending, failed, expired, or cancelled orders do not invoke cleanup. This method does not create an HTTP endpoint.

## State and validation rules

1. `POST /cart/items` requires non-empty valid product and SKU identifiers plus an integer quantity.
2. For quantity greater than zero, Products must confirm published visibility, SKU membership, and `stock >= quantity` before Cart changes Redis.
3. Product/SKU lookup or stock validation failure leaves the existing field and key TTL unchanged.
4. Quantity less than or equal to zero deletes that field; deleting a missing field is idempotent.
5. A Cart read marks a line unavailable if its Product is unpublished/missing, its SKU was removed, or current stock is below the stored quantity. Unavailable details are null, subtotal is zero, the field remains removable, and no total includes it.
6. Redis or Products read failure is explicit; it does not produce a success-shaped empty Cart.
7. Failed, pending, expired, or cancelled orders do not trigger `removeOrderedItems`.
8. A finalized-order cleanup may be retried. It cannot remove a field whose quantity differs from the order snapshot.
