# Vaultly Architecture — Milestone 1

## Trust boundary

```text
Master password + plaintext item
        |
        | browser only
        v
React Web Crypto (PBKDF2 + AES-GCM)
        |
        | encrypted vault key + ciphertext
        v
NestJS API -> PostgreSQL
```

The account password authenticates the user. The separate vault master password derives a browser-only key-encryption key. A random vault key encrypts every vault item.

## Backend modules

- `auth`: account registration, Argon2id password hashing, short-lived access JWTs, hashed refresh-token sessions and HTTP-only refresh cookies.
- `vault`: encrypted vault initialization, encrypted item CRUD, soft deletion, encrypted version history and optimistic concurrency.
- `prisma`: database lifecycle and typed persistence.
- `health`: readiness endpoint for local and cloud deployment.

## Concurrency protection

Every vault item has a monotonically increasing `version`. Updates include `expectedVersion`. The API updates only when the stored version matches; otherwise it returns HTTP 409 so one browser tab cannot silently overwrite another.

## Next architecture milestone

1. Transactional outbox table and publisher.
2. Amazon SQS security-scan worker.
3. Redis token-bucket limiting for outbound breach-provider calls.
4. Retry, exponential backoff, circuit breaker and dead-letter queue.
5. Idempotent Razorpay purchase creation and webhook processing.
