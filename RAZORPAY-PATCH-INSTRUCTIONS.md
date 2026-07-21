# Apply the Razorpay Standard Checkout patch

From the existing Vaultly project directory:

```bash
unzip -o ~/Downloads/vaultly-razorpay-checkout-patch.zip
npm install
```

Create or update `apps/api/.env` with the Razorpay Test Mode Key ID and Key Secret you received. Do not put the Key Secret in the web application.

```env
PAYMENT_PROVIDER=RAZORPAY
RAZORPAY_KEY_ID=your_test_key_id
RAZORPAY_KEY_SECRET=your_test_key_secret
```

Create or update `apps/web/.env`:

```env
VITE_API_URL=http://localhost:4000/api/v1
VITE_RAZORPAY_KEY_ID=your_test_key_id
```

Restart all processes after changing environment variables:

```bash
npm run dev
```

Open `http://localhost:5173`, sign in, unlock the vault, open **Billing**, and click **Pay with Razorpay**.
