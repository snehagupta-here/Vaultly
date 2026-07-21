# Vaultly

Vaultly is a personal, zero-knowledge password manager built with React, NestJS, PostgreSQL, Redis/BullMQ and AWS-ready infrastructure.

## What is implemented

- Client-side AES-256-GCM encryption of complete vault payloads
- Separate account password and vault master password
- Argon2id authentication, short-lived access tokens and hashed refresh-token sessions
- Logins, secure notes, API keys, cards, Wi-Fi passwords and recovery codes
- Favorites, tags, search, password generator, strength checks and clipboard auto-clear
- Inactivity auto-lock, Recently Deleted, encrypted version history and optimistic concurrency
- Master-password rotation by re-wrapping the random vault key
- Encrypted backup export/import
- Local weak/reused/old password analysis
- Privacy-preserving Pwned Password range scans
- Redis outbound rate limiting and 24-hour prefix caching
- Transactional outbox, BullMQ worker, exponential retries, idempotent consumers and a dead-letter queue
- Immutable audit history, notifications, session management and reliability dashboard
- Idempotent plan purchase, Razorpay Standard Web Checkout, server-side signature verification and webhook deduplication
- Atomic credit deduction with row locking and an immutable ledger
- Docker, CI, tests, load scripts and AWS Terraform baseline

## Local startup

Use Node.js 24 LTS.

```bash
cp .env.example .env
cp .env apps/api/.env
cp apps/web/.env.example apps/web/.env

docker compose up -d
npm install
npm run db:generate
npm run db:deploy
npm run dev
```

`npm run dev` starts three processes:

- API: `http://localhost:4000/api/v1`
- Worker: BullMQ domain-event worker
- React: `http://localhost:5173`

Swagger: `http://localhost:4000/docs`

## Razorpay Test Mode

Install dependencies, then place the Test Mode credentials in `apps/api/.env`. Put only the Key ID in `apps/web/.env` as `VITE_RAZORPAY_KEY_ID`. The Premium button creates a server-side order, opens Razorpay Standard Checkout, and verifies the returned signature before activating the subscription. See `docs/RAZORPAY-INTEGRATION.md`.

## Upgrade from Milestone 2

After overlaying the completion patch:

```bash
npm install
npm run db:generate
npm run db:deploy
npm run dev
```

The `0002_enterprise` migration adds security scans, outbox events, billing, subscriptions, credits, notifications and settings.

## Important security boundary

The backend stores ciphertext and never receives plaintext vault items or the vault master password. For breach scanning, the browser hashes passwords and sends only unique five-character SHA-1 prefixes. The browser performs the suffix match locally.

This is an educational, interview-ready implementation. A production password manager still requires independent cryptographic review, penetration testing, incident response procedures and a formally designed recovery protocol.
