# Event Catalog

| Event | Producer | Consumer/Effect |
|---|---|---|
| `user.registered` | Auth transaction | Durable welcome event placeholder |
| `vault.created` | Vault transaction | Audit/analytics extension point |
| `vault.item.created` | Vault transaction | Durable activity extension point |
| `vault.item.updated` | Vault transaction | Idempotent worker acknowledgement |
| `vault.item.deleted` | Vault transaction | Durable activity extension point |
| `security.scan.requested` | Scan transaction | Worker fetches HIBP prefix ranges |
| `security.scan.completed` | Browser summary transaction | Notification/analytics extension point |
| `security.breach.detected` | Browser summary transaction | Security alert notification |
| `payment.succeeded` | Payment transaction | Premium activation notification |
| `credits.debited` | Credit transaction | Usage analytics extension point |
