# Complete Milestone

## User-facing modules

1. Authentication and revocable sessions
2. Zero-knowledge encrypted vault
3. Six encrypted item types, tags and favorites
4. Password generation and secure clipboard handling
5. Encrypted version history and soft deletion
6. Security dashboard and breach range scan
7. Audit history and notifications
8. Billing, subscriptions and credits
9. Preferences, password rotation and encrypted backups
10. Reliability dashboard for queue/outbox/DLQ

## Event flow

```text
API transaction
  ├─ business row
  ├─ audit row
  └─ outbox row
        ↓
Outbox publisher
        ↓
BullMQ domain queue
        ↓
Idempotent worker
  ├─ retry with exponential backoff
  ├─ notification/security side effect
  └─ processed-event record
        ↓ permanent failure
Dead-letter queue → visible replay action
```

## Breach scan flow

```text
Browser decrypts item
Browser computes SHA-1
Browser sends only unique 5-character prefixes
API writes scan + outbox atomically
Worker fetches padded range responses under Redis rate limiting
Browser receives ranges and matches suffixes locally
Browser posts only aggregate score and affected item IDs
```

## Duplicate payment protection

- Browser creates one `Idempotency-Key` for the checkout attempt.
- `(userId, idempotencyKey)` is unique for both the purchase and idempotency record.
- Repeated requests return the existing purchase/provider order.
- Checkout signatures are verified server-side.
- Webhook event IDs are unique per provider.
- Subscription and credit grants use unique purchase references.

## Atomic credit deduction

The debit transaction runs at serializable isolation, locks the user's balance row with `FOR UPDATE`, checks available credits, updates the balance and creates the immutable ledger record in the same transaction.
