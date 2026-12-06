# Data Model

## Account

Represents a local or external identity owner.

| Field | Type | Rules |
|---|---|---|
| id | string | Unique, system-generated |
| email | normalized string | Unique, case-insensitive, required |
| fullName | string | Required for local registration |
| passwordHash | string or null | Required only for LOCAL |
| role | enum | USER or ADMIN; external provider accounts default to USER |
| provider | enum | LOCAL, GOOGLE, or GITHUB; primary credential provider for account discovery |
| isActive | boolean | Default true |
| avatarUrl | string or null | Optional provider profile data |
| createdAt | date | System-generated |
| updatedAt | date | System-updated |

## Provider Identity

Represents an external provider identity independently from the account's local credentials.

| Field | Type | Rules |
|---|---|---|
| id | string | Unique, system-generated |
| accountId | string | References Account |
| provider | enum | GOOGLE or GITHUB |
| providerId | string | Required; unique together with provider |
| verifiedEmail | normalized string | Required by the provider flow |
| createdAt | date | System-generated |
| updatedAt | date | System-updated |

### Validation and indexes

- Email format is validated before normalization.
- Unique normalized email index.
- Unique compound key for provider plus providerId on ProviderIdentity.
- An account may have a local password and multiple provider identities.
- Password hash must be absent for accounts that have no local credential.
- Role cannot be accepted from public registration input.
- Account creation and provider identity linking that write both records MUST use `prisma.$transaction()`.

## Session

Represents a user sign-in session. Redis is authoritative for active refresh sessions.

| Field | Type | Rules |
|---|---|---|
| userId | string | References Account |
| tokenId | string | Unique session identifier |
| issuedAt | date | System-generated |
| expiresAt | date | 7 days from issuance |

Redis key: `refresh_token:<userId>:<tokenId>`; value contains no plaintext credentials beyond the refresh session identifier as required by signing data.

Redis account index: `refresh_sessions:<userId>` contains active `tokenId` members and expires with the longest-lived refresh session. Logout removes only the current key and set member; replay revocation atomically deletes every indexed key and the account set.

## Revoked Access Identifier

Redis key: `blacklist:<jti>` with TTL equal to the access token's remaining lifetime.

## State Transitions

1. Account created: `isActive=true`, role `USER`.
2. Account deactivated: protected account access stops; existing refresh and access credentials become unusable.
3. Refresh valid: consume old session and create a new session.
4. Refresh replay: revoke all sessions for the account.
5. Logout: remove current refresh key and add current access jti to the blacklist.
