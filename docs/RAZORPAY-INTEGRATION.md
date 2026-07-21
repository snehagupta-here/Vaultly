# Razorpay Standard Checkout

Vaultly uses its existing billing purchase flow rather than exposing a client-controlled amount endpoint.

## Endpoints

- `POST /api/v1/billing/purchases`
  - Requires authentication and an `Idempotency-Key` header.
  - Body: `{ "planCode": "PREMIUM", "provider": "RAZORPAY" }`
  - The server reads the amount and currency from the selected plan, creates a local purchase, and creates the Razorpay order.
- `POST /api/v1/billing/razorpay/verify`
  - Requires authentication.
  - Verifies `order_id + "|" + payment_id` using HMAC-SHA256 and the server-only key secret.
- `POST /api/v1/billing/webhooks/razorpay`
  - Existing optional webhook endpoint for captured-payment reconciliation and duplicate-event protection.

## Environment

Backend: `apps/api/.env`

```env
PAYMENT_PROVIDER=RAZORPAY
RAZORPAY_KEY_ID=rzp_test_replace_me
RAZORPAY_KEY_SECRET=replace_me
RAZORPAY_WEBHOOK_SECRET=replace_me_when_webhooks_are_enabled
```

Frontend: `apps/web/.env`

```env
VITE_API_URL=http://localhost:4000/api/v1
VITE_RAZORPAY_KEY_ID=rzp_test_replace_me
```

Only the Key ID is exposed to Vite. The Key Secret and webhook secret must remain in the backend environment.

## Test flow

1. Run PostgreSQL and Redis with `docker compose up -d`.
2. Install dependencies using `npm install`.
3. Apply migrations using `npm run db:generate && npm run db:deploy`.
4. Start the API, worker and frontend using `npm run dev`.
5. Sign in, unlock the vault and open **Billing**.
6. Click **Pay with Razorpay** on the Premium plan.
7. Complete a Razorpay Test Mode payment.
8. The browser sends the three checkout fields to the verification endpoint.
9. The backend activates Premium only after the signature matches.

## Failure behavior

- Amount below 100 paise: rejected by the backend.
- Invalid Razorpay API credentials: `401`.
- Razorpay order API error: `500`.
- Missing verification fields: `400` through DTO validation.
- Signature mismatch: `400`; purchase remains unpaid.
- Checkout dismissal: UI reports cancellation without activating Premium.
- `payment.failed`: UI reports the Razorpay error.
- Repeated button clicks: one in-flight modal plus purchase idempotency prevents duplicate order creation for the attempt.
