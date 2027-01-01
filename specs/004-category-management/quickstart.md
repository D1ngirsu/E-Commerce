# Category Management Quickstart

## Prerequisites

- MongoDB and Redis are available through the repository Docker Compose setup.
- Environment variables for database and Redis are configured.
- An authenticated administrator account is available for mutation tests.

## Validation scenarios

1. Start the API and request `GET /api/v1/categories` without authentication.
   - Expected: `200` and a nested category tree or an empty collection.
2. Request `GET /api/v1/categories/{slug}` for an existing category.
   - Expected: `200` with category, parent context, and direct children.
3. Request an unknown slug.
   - Expected: `404`.
4. As administrator, create a root category and a child category.
   - Expected: `201`/success responses and both categories appear in the public tree.
5. Attempt to create a duplicate live slug.
   - Expected: conflict/rejection and unchanged category state.
6. Attempt to set a category parent to itself or a descendant.
   - Expected: circular-parent rejection.
7. Rename a category.
   - Expected: live slug changes; request to old slug redirects to the current slug.
8. Attempt delete with a child or assigned product.
   - Expected: deletion rejection and unchanged category.
9. Delete an eligible leaf with no assigned products.
   - Expected: category removed and public tree refreshes within 60 seconds.
10. Attempt mutation while a concurrent prerequisite changes.
   - Expected: conflicted mutation is rejected without partial hierarchy changes.

## Repository checks

Run from `nestjs-ecommerce-api/`:

```text
npm run test
npm run test:e2e
npm run build
```

## Expected evidence

- Public and administrator authorization tests.
- Slug uniqueness and old-slug redirect tests.
- Cycle, parent existence, delete constraint, and concurrent-conflict tests.
- Public tree cache and 60-second refresh tests.

## SC-001 normal-load benchmark

- Dataset: at least 1,000 categories with a hierarchy of at least 5 levels, including 100 roots and 20 categories with assigned products.
- Warm-up: populate `categories:tree`, run 100 warm-up requests, then discard those timings.
- Load profile: 20 concurrent virtual users for 5 minutes, issuing `GET /api/v1/categories` with no mutations during the measurement window.
- Pass criterion: at least 95% of measured requests complete in under 2 seconds.
- Record: Node.js/NestJS/Prisma/Redis/MongoDB versions, host CPU/memory, Redis and MongoDB placement, dataset size, concurrency, request count, 95th-percentile latency, percentage under 2 seconds, and failure count.

## SC-006 usability protocol

- Recruit 20 representative guest/customer participants.
- Give each participant the same 2-minute task to find one named category and report a direct subcategory.
- Record first-attempt success separately from eventual success.
- Pass criterion: at least 19 of 20 participants succeed on the first attempt within 2 minutes.
- Record participant count, task text, environment/device, first-attempt outcomes, elapsed time, and any assistance.
