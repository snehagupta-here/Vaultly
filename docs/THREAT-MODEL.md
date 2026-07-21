# Threat Model

## Protected assets

- Vault master password
- Random vault data-encryption key
- Decrypted credentials and notes
- Authentication credentials and refresh tokens
- Payment and credit records

## Main controls

- Complete sensitive payload encrypted in the browser with AES-GCM
- Master password is never submitted to NestJS
- Account password stored with Argon2id
- Access token held in memory; refresh token stored in an HTTP-only, SameSite cookie
- Refresh token stored only as an Argon2id hash server-side
- Per-session revocation and revoke-all-other-sessions
- Optimistic concurrency to prevent silent overwrites
- Audit records for sensitive mutations
- Helmet headers, strict DTO validation and constrained CORS
- Redis login throttling and outbound provider throttling
- Payment HMAC verification and idempotent webhook processing

## Known limitations

- A compromised browser runtime can read secrets while the vault is unlocked.
- There is no audited account-recovery protocol.
- PBKDF2 is used because it is available in Web Crypto; a production design may use a reviewed memory-hard browser KDF.
- Metadata such as user email, item count, timestamps and security-scan timing remains visible to the service.
- Item IDs affected by a breach scan are reported to the backend, but plaintext passwords and full password hashes are not.
- Encrypted backup import assumes the backup uses the current vault key.
