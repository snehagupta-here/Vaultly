# Milestone 2 — Vault usability and recovery

## New frontend behavior

### Password generator

The generator uses `crypto.getRandomValues()` rather than `Math.random()`. It guarantees at least one character from every enabled character set and uses rejection sampling to avoid modulo bias.

### Clipboard safety

Username and password values can be copied from the list or editor. Vaultly attempts to clear the clipboard after 30 seconds only when it can verify that the clipboard still contains the value copied by Vaultly. This avoids overwriting newer clipboard content.

### Auto-lock

The decrypted vault key remains in React memory. Mouse, keyboard, touch and scroll activity reset a five-minute timer. When it expires, the context discards the key and the unlock page is shown.

### Recently Deleted

The frontend now loads both active and soft-deleted ciphertext records. Deleted records are decrypted locally and can be restored through the existing backend endpoint.

### Version history

`GET /vault/items/:id/versions` returns encrypted snapshots after verifying vault ownership. React decrypts the snapshots. Selecting an old version loads it into the editor; saving creates a new current version rather than modifying history.

## Runtime fixes included

- Nest development mode now uses `nest start --watch` so decorator metadata is available for dependency injection.
- `ConfigService` injection in `JwtStrategy` is explicit.
- `cookie-parser` uses a CommonJS-compatible import.
- `esModuleInterop` is enabled in the API TypeScript configuration.
