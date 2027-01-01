# Research: Products Module

## Decisions

### Category module boundary

- **Decision**: Treat Category 004 as the owner of category identity, hierarchy, live slug, rename aliases, cache, and CRUD integrity. Products should validate/use the shared Category identity and should not add a second category hierarchy or slug authority.
- **Rationale**: The Category 004 specification and data model define full category behavior, while Products needs category existence for product association only.
- **Alternatives considered**: Keep a separate minimum Category model in Products permanently. This was rejected because it creates two category authorities and complicates integration. A temporary fallback is acceptable only for isolated implementation and must be linked/replaced during integration.

### Embedded variants and SKU uniqueness

- **Decision**: Store each product's variants as an embedded Prisma composite-type array. Define a model-level unique constraint on `variants.sku` for uniqueness across product documents, and validate uniqueness among variants in the same create/update payload before writing.
- **Rationale**: The project constitution requires embedded variants. Prisma ORM v6 documents model-level unique constraints on composite-type fields. MongoDB's unique multikey index prevents the same indexed value in different documents, but allows repeated array values within a single document; application validation is therefore also required.
- **Alternatives considered**: Store variants in a separate collection with a unique SKU field. This provides a direct record-level unique constraint but breaks the required embedded-variant model and adds another collection and relation.
- **Sources**:
  - [Prisma v6 composite types](https://www.prisma.io/docs/orm/v6/prisma-client/special-fields-and-types/composite-types)
  - [Prisma v6 composite-type unique constraints](https://www.prisma.io/docs/orm/v6/prisma-schema/data-model/models#defining-a-unique-field)
  - [MongoDB unique multikey indexes](https://www.mongodb.com/docs/manual/core/indexes/index-types/index-multikey/#unique-multikey-indexes)

### MongoDB persistence and indexes

- **Decision**: Use ObjectId-backed model IDs, `db push`/`generate`, a unique slug index, a compound `[categoryId, isPublished]` index, a unique `variants.sku` index, and an index over embedded order snapshot product IDs.
- **Rationale**: These indexes serve specified lookups and enforce uniqueness at the database boundary. Prisma's MongoDB connector requires a replica set for transactions; Docker Compose already provisions a single-node `rs0` replica set.
- **Alternatives considered**: A relational store or a separate variant collection would violate the configured stack or the constitution's embedded-document rule.
- **Sources**:
  - [Prisma v6 MongoDB connector](https://www.prisma.io/docs/orm/v6/overview/databases/mongodb)
  - [Prisma v6 indexes](https://www.prisma.io/docs/orm/v6/prisma-schema/data-model/indexes)

### Search and list filtering

- **Decision**: Use Prisma filters for category, product base price or any variant price, and case-insensitive contains matching on name/description. Trim query whitespace. Use database count plus paginated query and a deterministic tie-breaker.
- **Rationale**: This preserves the specification's filtering semantics and uses built-in MongoDB connector behavior without a search service or added dependency.
- **Alternatives considered**: Introduce a dedicated text-search engine or a new database index strategy. Neither is required by the current scale/scope; no list-latency target was specified.
- **Source**: [Prisma v6 case-insensitive filtering](https://www.prisma.io/docs/orm/v6/prisma-client/queries/case-sensitivity#options-for-case-insensitive-filtering)

### Optional administrator authentication on public reads

- **Decision**: Add optional-auth metadata handled by the global JWT guard only for the product list/detail routes. No token means public access; a supplied token must validate; role-based visibility is applied only after successful authentication.
- **Rationale**: The existing global `JwtAuthGuard` returns immediately for `@Public()` routes, so those routes cannot currently distinguish an anonymous visitor from an administrator. A narrowly scoped optional-auth path supports the spec's administrator access to unpublished products without making the whole API optional-auth.
- **Alternatives considered**: Add separate admin-only read routes. This duplicates read behavior and diverges from the specified public list/detail interactions.
- **Source**: Existing `src/common/guards/jwt-auth.guard.ts`, `src/common/decorators/public.decorator.ts`, `src/common/guards/roles.guard.ts`, and `src/modules/auth/auth.controller.ts`.

### Category and order dependencies (working scope)

- **Working planning decision (not user-confirmed)**: Use the shared Category ownership from module 004 for live identity/slug and hierarchy behavior; an isolated implementation may use only a temporary minimum Category record for existence checks, not as a second authority. Add an embedded order-item snapshot shape containing `productId`. Maintain a product reference count transactionally as a concurrency guard for safe hard deletion; retain an index on snapshot product IDs for audits and reference checks. Do not add category-management or order/checkout endpoints.
- **Rationale**: `src/modules/categories/` and `src/modules/orders/` are empty and the current Prisma schema contains neither model. Without these persistence shapes, category validation and order-safe hard deletion cannot be implemented or tested.
- **Alternatives considered**: Treat Category and Order models as already present (contradicted by the repository); remove reference checks or always soft-delete products (contradicted by FR-014).
- **Reference integrity**: Order snapshots are the source of truth when deciding whether to retain a product. Removal checks for a snapshot and a positive `orderReferenceCount` inside a transaction; either signal causes a hide, and a mismatch is logged and handled conservatively. Every future order writer must insert the snapshot and increment the product count in the same transaction so concurrent order creation conflicts with removal. Full order lifecycle behavior remains out of scope.

### Redis cache behavior and failure handling

- **Decision**: Cache only the assembled product-detail response under `product:detail:<slug>` for 600 seconds; invalidate the previous and current slug after a rename, and the affected slug after other changes. On a Redis read/write error, emit a warning and continue from authoritative product data when possible; never treat malformed cached JSON as a valid product.
- **Rationale**: The key and TTL follow the source requirement. Product data remains authoritative in MongoDB, and an unavailable optimization should not silently hide otherwise readable catalog data. Explicit warning logs preserve observability.
- **Alternatives considered**: Cache catalog listing results (outside the required cache scope); fail all product reads on a Redis outage (unnecessarily couples public detail availability to a cache).
- **Source**: Existing `src/infrastructure/redis/redis.service.ts` exposes the configured ioredis client and the Redis key namespace is new and isolated.

## Constraints and Risks

- The source tree has no category, order, cart, inventory, response-interceptor, or exception-filter implementation beyond the auth-related pieces. The plan must not assume these modules already exist.
- SC-001 is measured over 1,000 sequential warm-cache calls from immediately before the service's Redis lookup through payload decoding; at least 950 must be below 5 ms. Authorization, HTTP serialization, client/network latency, and database misses are excluded; runtime and environment are recorded.
- Before checkout is enabled, the inventory owner must provide an atomic guard that rejects SKU/stock edits with HTTP 409 while a reservation is active. Product management will not access inventory-lock keys.
- Embedded-array unique constraints do not reject duplicate SKUs inside one product document. The application validation test is mandatory even when the database index exists.
- Product-reference counts and embedded order snapshots must remain synchronized transactionally when order creation is implemented; until then, tests seed snapshots/counts directly and removal checks snapshot presence as well as the count.
