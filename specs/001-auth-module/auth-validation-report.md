# Authentication Validation Report

## Validation Results

| Check | Result |
|---|---|
| Prisma schema validation | PASS |
| Prisma client generation | PASS |
| Auth unit and guard tests | PASS - 33 tests |
| Auth e2e tests | PASS - 18 tests |
| Full production build | PASS |
| Prisma `db push` / MongoDB `rs0` | BLOCKED - Docker unavailable and no MongoDB listener |

## Latency Assertions

- T018/T019 refresh latency: at least 99% of normal refresh attempts complete within 10 seconds.
- T035/T036 protected-decision latency: at least 95% of protected JWT/role decisions complete within 10 milliseconds.

Both assertions are implemented in unit and/or e2e tests and passed in the runnable validation environment.

## Security Logging

Authentication failures and security revocations are emitted as JSON-formatted Nest application log messages.
The logs identify event, operation, reason, and account ID where applicable, without password, access-token, or refresh-token values.
