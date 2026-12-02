# PromptPack Marketplace — Creator Onboarding Guide

Welcome to the PromptPack Marketplace! This guide walks you through creating, signing, and publishing your own `.promptpack` files.

## Quick Start

### Prerequisites

- **Rust** 1.75+ (for `sign-pack` and `eval-pack` CLIs)
- **Ed25519 key pair** (for signing packs)
- **Ollama** running locally (for eval)
- **Stripe + Cloudflare R2** (for paid packs via `workers/fulfillment/`, optional)

### Install the CLI

Install the `sign-pack` and `eval-pack` CLI binaries directly via Cargo:

```bash
cargo install --git https://github.com/earnerbaymalay/promptpack-marketplace --bin sign-pack --bin eval-pack --locked
```

Or build from source at the repository root:

```bash
git clone https://github.com/earnerbaymalay/promptpack-marketplace
cd promptpack-marketplace
cargo build --release --bin sign-pack --bin eval-pack
```

---

## 1. Generate Your Signing Key

Every pack must be signed with an Ed25519 key. This proves authorship and prevents tampering.

```bash
# Generate a new key pair (saved to %APPDATA%\promptpack\creator.key on Windows or ~/.config/promptpack/creator.key)
sign-pack keygen
```

**Keep `creator.key` secure!** Back it up offline and never commit it to git. Your public key hex is automatically embedded in `metadata.author_pubkey` and `signature.public_key` when signing.

---

## 2. Create Your Pack

A `.promptpack` is a JSON file with this structure:

```json
{
  "metadata": {
    "id": "sha256(public_key:pack_name)[:16]",
    "name": "my-awesome-pack",
    "version": "1.0.0",
    "author": "your-github-handle",
    "author_pubkey": "your-public-key-hex",
    "description": "What this pack does",
    "tags": ["coding", "rust", "testing"],
    "created_at": "2026-01-15T10:30:00Z",
    "updated_at": "2026-01-15T10:30:00Z",
    "license": "MIT",
    "homepage": "https://github.com/you/your-pack",
    "repository": "https://github.com/you/your-pack"
  },
  "prompt": {
    "system": "You are an expert Rust developer...",
    "user_template": "Write a test for {function_name} that covers {coverage_target}",
    "few_shot": [
      {
        "input": { "function_name": "add", "coverage_target": "edge cases" },
        "output": "#[test] fn test_add_edge_cases() { ... }"
      }
    ],
    "variables": {
      "function_name": { "type": "string", "description": "Function to test", "required": true },
      "coverage_target": { "type": "string", "description": "What to cover", "required": true, "default": "happy path" }
    }
  },
  "eval": {
    "test_cases": [
      {
        "name": "basic_add",
        "input": { "function_name": "add", "coverage_target": "basic cases" },
        "expected_output": "Tests for positive/negative/zero",
        "criteria": ["Covers positive numbers", "Covers negative numbers", "Covers zero"]
      }
    ],
    "metrics": [
      { "name": "coverage", "weight": 0.5, "threshold": 0.8 },
      { "name": "correctness", "weight": 0.5, "threshold": 0.9 }
    ],
    "judge_model": "qwen2.5-coder:1.5b",
    "threshold": 0.7
  },
  "signature": {
    "algorithm": "ed25519",
    "public_key": "your-public-key-hex",
    "signature": "base64-ed25519-signature",
    "signed_at": "2026-01-15T10:30:00Z"
  }
}
```

### Using the CLI to Sign & Verify a Pack

```bash
# Sign one or more .promptpack JSON files
sign-pack sign ./packs/my-pack.promptpack

# Verify signatures, author_pubkey, and deterministic pack ID
sign-pack verify ./packs/my-pack.promptpack
```

`sign-pack` will:
1. Read your Ed25519 key from your local `creator.key`
2. Compute the deterministic pack ID (`sha256("<public_key>:<name>")[:16]`)
3. Sign the canonical `BTreeMap` digest with Ed25519
4. Write the signed `.promptpack` file

---

## 3. Run Local Evaluation

Test your pack against your local Ollama models:

```bash
# Eval a pack file directly
eval-pack ./packs/my-pack.promptpack --model qwen2.5-coder:7b
```

Results include:
- **TTFT** (Time To First Token)
- **TPOT** (Time Per Output Token)
- **Tokens/sec**
- **Quality score** (0-1 from judge model)
- **Pass/fail** per test case

---

## 4. Publish to the Marketplace

### Free Packs

For free starter packs (`price_usd: 0`), commit the signed `.promptpack` file into `packs/` in [promptpack-index](https://github.com/earnerbaymalay/promptpack-index), regenerate the index entry with its real 128-char Ed25519 signature, and open a PR:

```bash
sign-pack index --out ./public/index.json --base-url https://earnerbaymalay.github.io/promptpack-index/packs ./packs/*.promptpack
```

### Paid Packs (Server-Side Stripe + Private R2)

Stripe secret keys (`sk_...`) and webhook secrets (`whsec_...`) are **never** stored in the desktop client or `localStorage`. Paid packs are fulfilled server-side via the Cloudflare Worker in `workers/fulfillment/`:

1. **Deploy the Fulfillment Worker** (see [`workers/fulfillment/README.md`](../workers/fulfillment/README.md)):
   - Create the private R2 bucket (`promptpack-paid-packs`) and `LICENSES_KV` namespace.
   - Upload paid `.promptpack` archives to private R2 at `packs/<pack_id>.promptpack`.
   - Set `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `DOWNLOAD_SIGNING_SECRET`, and R2 credentials via `wrangler secret put`.
2. **Register the Stripe Webhook**:
   - Stripe Dashboard → Developers → Webhooks → `https://<your-worker-domain>/api/webhook/stripe`
   - Subscribe to `checkout.session.completed`.
3. **Configure the Desktop App**:
   - Settings → Stripe Fulfillment → set your **Fulfillment Worker URL** (and optional publishable key `pk_...`).
4. **List metadata in `promptpack-index`**:
   - Add the catalog entry with `price_usd > 0`, `"download_url": ""`, and the real 128-hex-char Ed25519 signature (never commit paid `.promptpack` binaries into the public `promptpack-index` repo).

The fulfillment worker will:
- Create Stripe Checkout Sessions server-side (`POST /api/checkout`)
- Verify `Stripe-Signature` on `checkout.session.completed` (`POST /api/webhook/stripe`)
- Mint 15-minute pre-signed private R2 download URLs (`GET /api/fulfill`) after verified payment

---

## 6. Pack Registry Index

The marketplace reads from a JSON index at `https://earnerbaymalay.github.io/promptpack-index/index.json`. Format:

```json
{
  "version": 1,
  "updated_at": "2026-01-15T10:30:00Z",
  "packs": [
    {
      "id": "a1b2c3d4e5f6",
      "name": "rust-test-generator",
      "version": "1.0.0",
      "author": "rustacean",
      "description": "Generates comprehensive Rust tests",
      "tags": ["rust", "testing", "codegen"],
      "download_url": "https://github.com/user/repo/releases/download/v1.0.0/pack.promptpack",
      "signature": "ed25519-signature-hex",
      "price_usd": 0.0,
      "created_at": "2026-01-15T10:30:00Z",
      "updated_at": "2026-01-15T10:30:00Z"
    }
  ]
}
```

To add your pack:
1. Fork the `promptpack-index` repo
2. Add your pack entry to `index.json`
3. Host your `.promptpack` file at the `download_url`
3. Open a PR

---

## 7. Best Practices

### Pack Design
- **Single responsibility**: Each pack does one thing well
- **Clear variables**: Use descriptive names, add defaults
- **Good few-shots**: 3-5 examples covering common cases
- **Realistic test cases**: Match real-world usage

### Security
- **Never commit private keys** to git
- **Use environment variables** for keys in CI
- **Rotate keys annually** (re-sign packs with new key)
- **Verify signatures** before installing any pack

### Versioning
- **Semantic versioning**: MAJOR.MINOR.PATCH
- **Update `updated_at`** on every change
- **Re-sign** after any metadata change

### Pricing
- **Free tiers**: Great for adoption
- **Paid tiers**: $5-50 for specialized packs
- **Subscription**: Not yet supported (planned)

---

## 7. Troubleshooting

### "Signature invalid"
- Check private key matches public key in metadata
- Ensure pack wasn't modified after signing
- Re-run `create_pack` to re-sign

### "Pack ID mismatch"
- Pack ID = first 16 chars of SHA256(`public_key:pack_name`)
- Don't manually edit the `id` field

### "Eval failed: model not found"
- Ensure model is pulled: `ollama pull qwen2.5-coder:1.5b`
- Check Ollama is running: `ollama ps`

### Stripe webhook not receiving events
- Check webhook URL is accessible from internet (use ngrok for local)
- Verify webhook secret matches Stripe dashboard
- Check server logs for signature verification errors

---

## 8. Resources

- **CLI Reference**: `promptpack --help`
- **Spec**: `SPEC.promptpack.md`
- **Marketplace App**: `cargo tauri dev` in `promptpack-marketplace/`
- **Registry Index**: `https://earnerbaymalay.github.io/promptpack-index/`
- **Issues**: https://github.com/earnerbaymalay/promptpack-marketplace/issues

---

## 9. Support

- **GitHub Discussions**: For questions and pack showcases
- **Discord**: #promptpack-marketplace (invite in repo)
- **Email**: earn@palexus.dev

---

*Happy packing! 📦*