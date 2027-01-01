# Data Model: Products Module

The current Prisma schema contains only account and provider-identity models. This feature adds product data; the Orders feature owns order-snapshot persistence needed to preserve order history. Category ownership is aligned with `specs/004-category-management/`; Products uses the shared Category entity and live slug contract rather than implementing a second hierarchy or slug authority. It does not add category-management or order/checkout APIs.

## Product

Represents a catalog listing and its embedded purchase variants.

| Field | Type | Rules |
|---|---|---|
| id | ObjectId string | Unique, system-generated |
| name | string | Required |
| slug | string | Required; deterministic from name; unique across products |
| description | string | Required |
| basePrice | number | Non-negative |
| images | string[] | Image URLs |
| variants | ProductVariant[] | Embedded; may be empty |
| soldCount | integer | Default 0; gross committed units sold; increment on payment/COD confirmation and do not decrement on cancellation |
| ratingAvg | number | Default 0; system-managed |
| isPublished | boolean | Default true |
| categoryId | ObjectId string | Required reference to Category |
| orderReferenceCount | integer | Default 0; transactional concurrency guard, incremented with order snapshot writes |
| createdAt | date | System-generated |
| updatedAt | date | System-updated |

### Indexes

- Unique `slug`.
- Unique multikey `variants.sku` index; prevents a SKU from appearing in two separate product documents.
- Compound `[categoryId, isPublished]` index for public category listings.
- Product list sorting indexes may be added only if query-plan measurements show they are needed.

## ProductVariant (embedded composite type)

| Field | Type | Rules |
|---|---|---|
| sku | string | Required; unique across product documents; same-product duplicates rejected by application validation |
| price | number | Non-negative |
| stock | integer | Non-negative |
| attributes | JSON object | Dynamic option values such as color, size, or configuration |
| image | string or null | Optional image URL |

The variant is embedded to keep product detail reads self-contained. MongoDB's unique multikey index does not prevent duplicate SKU values inside one document; create and patch validation must check the complete proposed variant array before persistence. Database uniqueness conflicts across products are translated to a conflict response.

## ProductSlugAlias

Owned by the Products module. It records former Product slugs after canonical slug renames and provides HTTP 308 redirect lookup.

| Field | Type | Rules |
|---|---|---|
| id | ObjectId string | Unique, system-generated |
| productId | ObjectId string | Required reference to the Product |
| slug | string | Required; unique across live Product slugs and alias slugs |
| createdAt | date | System-generated |

A rename SHALL create an alias atomically with the Product slug update and create/cache invalidation. Alias lookup SHALL not return product data; it SHALL redirect only to the live canonical slug. Aliases SHALL be checked against live slugs and other aliases to prevent collision. Unexpired alias history is retained unless explicitly removed by a later data-retention decision.

## Category

Provides the shared classification required by product creation and updates. Category ownership and hierarchy behavior are defined by `specs/004-category-management/`; Products must not introduce a second category authority.

| Field | Type | Rules |
|---|---|---|
| id | ObjectId string | Unique, system-generated |
| name | string | Required |
| slug | string | Required, unique |
| parentId | ObjectId string or null | Optional shared hierarchy reference |
| createdAt | date | System-generated |
| updatedAt | date | System-updated |

The shared Category model may expose direct children/products through module-owned relations and a CategorySlugAlias model for renamed-category redirects. Products reference only the live Category identity and should resolve category associations through the Category module contract. Product writes reject a missing or unavailable category identifier. Hierarchy/cycle, CRUD, slug-alias, cache, and delete-integrity behavior remain exclusively in module 004.

If module 004 is unavailable during isolated Product implementation, an isolated temporary Category existence-validation table may contain only `id`, `name`, `slug`, `createdAt`, and `updatedAt`. It is planning/test-isolation fallback only, MUST not define parent/hierarchy fields or CategorySlugAlias, MUST NOT be used as a production shared authority, and MUST be migrated or linked/replaced by module 004 before production integration. No fallback Category table SHALL remain as an independent source of truth.

## Order and OrderItemSnapshot

Order and OrderItemSnapshot persistence are owned by the Orders module and are not created by this feature's Product schema task. This section documents the shared snapshot read contract required for Product removal; order lifecycle and checkout remain out of scope for Products.

| Snapshot field | Type | Rules |
|---|---|---|
| productId | ObjectId string | Required; identifies the source product |
| sku | string | Required purchase-time variant identifier |
| productName | string | Required purchase-time name |
| unitPrice | number | Required purchase-time price |
| quantity | integer | Positive |
| variantAttributes | JSON object | Purchase-time selected options; shared snapshot field name used by Orders |

The Orders module defines `Order` with a generated ObjectId `id`, an embedded `items: OrderItemSnapshot[]` list, and a generated `createdAt` timestamp, alongside its lifecycle fields. Order item snapshots are immutable purchase-history data and are the source of truth for references. Index embedded `items.productId` for reference checks and audits. Each order creation that adds a product snapshot increments that product's `orderReferenceCount` once per order in the same MongoDB transaction; if an aborted checkout removes its incomplete order, it decrements each corresponding count in that same transaction. This write-conflict guard serializes concurrent order creation and product removal. Removal checks both snapshot presence and count in a transaction: either signal hides and retains the product, while a mismatch is logged and handled conservatively. Hard-delete is allowed only when neither indicates a reference. Future order creation must reject or retry if the product was concurrently removed.

## State and validation rules

1. Product creation initializes `isPublished=true`, `soldCount=0`, `ratingAvg=0`, and `orderReferenceCount=0`.
2. Product names generate normalized slugs; a collision is a conflict, not an implicit suffix or overwrite.
3. Product and variant prices are non-negative; stock is a non-negative integer.
4. SKUs are unique within the submitted variant array and across product documents.
5. Product category references must exist before create/update succeeds.
6. Non-admin list/detail reads return published products only. Authenticated administrators may inspect unpublished products.
7. Updating a name changes the slug only after uniqueness validation; cache invalidation covers both old and new slug keys.
8. Removing a product with a matching order snapshot or positive `orderReferenceCount` changes `isPublished` to false; otherwise the product is deleted. A count/snapshot mismatch is logged and retained rather than deleted.
9. Product detail cache entries expire after 600 seconds and are invalidated immediately after successful mutation.
10. Product management does not directly access Redis cart or stock-lock keys. Before checkout is enabled, Products must use the shared Inventory API from Orders, which rejects SKU/stock edits with HTTP 409 while a reservation is active and prevents reservations from racing the edit.
