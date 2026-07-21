# Interview Demo Script

1. Create an account and explain Argon2id authentication versus the separate master password.
2. Create a login and show that PostgreSQL contains only ciphertext and IVs.
3. Edit the same item in two tabs and demonstrate the second update returning `409 Conflict`.
4. Update an item twice and restore an encrypted historical version.
5. Run the security scan while showing API, worker and Redis logs.
6. Explain that only five-character hash prefixes leave the browser and suffix matching is local.
7. Stop the worker, create a scan, restart the worker and show durable processing.
8. Configure an invalid HIBP URL to force retries and demonstrate the dead-letter replay screen.
9. Click Premium purchase repeatedly using the same idempotency key/load script and show one purchase ID.
10. Run concurrent credit debits and show that the balance never becomes negative.
11. Revoke a different browser session.
12. Change the master password and explain why every item does not need re-encryption.
