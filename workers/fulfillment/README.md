# PromptPack Edge Fulfillment Worker

Cloudflare Worker handling server-side Stripe Checkout session creation, `checkout.session.completed` webhook verification, and 15-minute pre-signed private Cloudflare R2 `.promptpack` delivery.

## Endpoints

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Health check |
| `POST` | `/api/checkout` | Creates a Stripe Checkout Session from `REGISTRY_INDEX_URL` pricing |
| `POST` | `/api/webhook/stripe` | Verifies `Stripe-Signature` (`whsec_...`) and records paid sessions in `LICENSES_KV` |
| `GET` | `/api/fulfill?session_id=...&pack_id=...` | Mints a 15-minute pre-signed R2 URL (or signed Worker stream URL) for a verified paid session |
| `GET` | `/api/download/stream?pack_id=...&token=...` | Streams a private R2 pack archive after verifying a 15-minute HMAC token |

## Deployment Runbook

1. Create the private R2 bucket and KV namespace:
   ```bash
   npx wrangler r2 bucket create promptpack-paid-packs
   npx wrangler kv namespace create LICENSES_KV
   ```
   Paste the KV namespace `id` into `wrangler.toml`.

2. Upload paid `.promptpack` archives into the private R2 bucket (keyed by pack ID):
   ```bash
   npx wrangler r2 object put promptpack-paid-packs/packs/477dc76230956dc0.promptpack --file ../../packs/legacy-modern.promptpack
   npx wrangler r2 object put promptpack-paid-packs/packs/4df1ecea35f1702d.promptpack --file ../../packs/security-analysis.promptpack
   npx wrangler r2 object put promptpack-paid-packs/packs/a02c7f838d901b4f.promptpack --file ../../packs/threat-modeling.promptpack
   ```

3. Set Cloudflare Worker secrets (never commit these):
   ```bash
   npx wrangler secret put STRIPE_SECRET_KEY
   npx wrangler secret put STRIPE_WEBHOOK_SECRET
   npx wrangler secret put DOWNLOAD_SIGNING_SECRET
   npx wrangler secret put R2_ACCOUNT_ID
   npx wrangler secret put R2_ACCESS_KEY_ID
   npx wrangler secret put R2_SECRET_ACCESS_KEY
   ```

4. Deploy and register the webhook URL (`https://<worker-domain>/api/webhook/stripe`) in Stripe Dashboard for `checkout.session.completed`:
   ```bash
   npm run deploy
   ```
