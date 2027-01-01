# Quickstart: Products Module

## Prerequisites

- Node.js and npm versions supported by the repository.
- Docker Compose.
- Dependencies installed in `nestjs-ecommerce-api/`.
- A local `.env` with the repository's existing MongoDB and Redis settings.
- MongoDB running as the configured `rs0` replica set; Redis available to the API.
- Category fixtures and integration behavior are aligned with `specs/004-category-management/`. Use the shared live Category/slug contract if module 004 is present; otherwise, isolated Product validation may use only the temporary minimum Category fallback described in [data-model.md](./data-model.md).

## Prepare a local database

From `nestjs-ecommerce-api/`, start only the required infrastructure:

```powershell
docker compose up -d mongodb redis
npx prisma db push
npx prisma generate
```

Use an isolated development database. `db push` changes the configured database schema; do not point this validation at production or shared data.

## Validate the product behavior

Run the focused product unit and e2e suites after implementation:

```powershell
npm test -- --runInBand modules/products
npm run test:e2e -- --runInBand test/products.e2e-spec.ts test/products.persistence.e2e-spec.ts
```

The e2e fixtures should provide at least two categories, published and unpublished products, multiple variant prices/SKUs, an order snapshot referencing one product, and a deliberately inconsistent snapshot/count case.

Verify these outcomes:

1. An anonymous customer can list and search published products, apply category and inclusive price filters, sort, and receive correct pagination metadata.
2. An anonymous request cannot see unpublished products; a valid administrator token can inspect them; an invalid supplied token is rejected.
3. Product details include category and variant data. A repeated detail request uses the 600-second detail cache. Warm the relevant Redis detail key and run without concurrent benchmark traffic, then time 1,000 sequential calls from immediately before the product-detail service's Redis lookup through cached-payload decoding. At least 950 calls must take under 5 ms. Include Redis lookup/decode time; exclude authorization, HTTP serialization, client/network latency, and database misses. Record Node.js/runtime versions, host/CPU, Redis placement, total samples, count under 5 ms, p95, and confirmation that no concurrent benchmark traffic was present.
4. Product creation/update rejects duplicate slugs, duplicate SKUs within the submitted variants, duplicate SKUs already stored for another product, malformed variants, and nonexistent categories.
5. A product update invalidates its detail cache; a rename invalidates both prior and current slug keys.
6. Removing a product with an order snapshot hides it even if `orderReferenceCount` is zero. A positive count also causes a hide; if the snapshot and count disagree, the product is retained and the inconsistency is logged. Only a product with no matching snapshot and a zero count is deleted.
7. Unauthorized create/update/remove attempts do not change product data.

## SC-003 representative-session protocol

- Recruit at least 20 representative customer/guest participants or use 20 scripted sessions with the same participant profile distribution.
- Give each session a published target product and a task to locate it using catalog search or filters.
- Score success only if the participant selects or identifies the target on its first search/filter session within 3 minutes.
- Pass criterion: at least 95% of representative sessions succeed.
- Record participant/session count, target products, search/filter tasks, device/context, first-session success, elapsed time, assistance, and any abandoned sessions.

## Run project quality gates

```powershell
npx prisma validate
npx prisma generate
npm test -- --runInBand
npm run test:e2e -- --runInBand
npm run build
```

The full project quality gates are expected to pass. Redis failure tests should verify that detail reads use authoritative database data when possible and that cache errors are logged rather than silently ignored. Before checkout is enabled, its inventory-owned guard must reject SKU/stock edits with HTTP 409 while a reservation is active; Products must not read or mutate stock-lock keys.

## Contract and model references

- API shapes and status codes: [products.openapi.yaml](./contracts/products.openapi.yaml)
- Product, variant, category, and order snapshot rules: [data-model.md](./data-model.md)
- Feature behavior and measurable outcomes: [spec.md](./spec.md)
- Shared Category ownership and hierarchy behavior: [../004-category-management/spec.md](../004-category-management/spec.md)
