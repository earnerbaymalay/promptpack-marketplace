<div align="center">

# PromptPack Marketplace

**Stop guessing if a prompt works. Verify its signature, benchmark it on your own hardware, and own it forever.**

[![Live Storefront](https://img.shields.io/badge/Storefront-Live%20Web%20Catalog-11111b?style=for-the-badge&logo=githubpages&logoColor=a6e3a1)](https://earnerbaymalay.github.io/promptpack-marketplace/)
[![Registry](https://img.shields.io/badge/Registry-Ed25519%20Signed-11111b?style=for-the-badge&logo=letsencrypt&logoColor=89b4fa)](https://earnerbaymalay.github.io/promptpack-index/index.json)
[![Stack](https://img.shields.io/badge/Tauri%202-Rust%20%2B%20Ollama-11111b?style=for-the-badge&logo=rust&logoColor=fab387)](#build-from-source)
[![License](https://img.shields.io/badge/License-Apache%202.0-11111b?style=for-the-badge)](LICENSE)

[Browse the Live Catalog](https://earnerbaymalay.github.io/promptpack-marketplace/) · [Explore Free Packs](#featured-packs) · [How Verification Works](#trust--delivery-architecture) · [Build & Run](#quick-start) · [For Creators](#ship-your-own-promptpack)

</div>

---

## The Problem with Prompt Marketplaces

Most prompt marketplaces sell unverified Markdown blobs behind cloud subscriptions:
- You have **zero proof** the prompts actually work on *your* model.
- You have **zero cryptographic guarantee** a pack wasn't tampered with.
- Your code and evals get sent to someone else's cloud.

**PromptPack Marketplace flips the model.** Every `.promptpack` is a portable, **Ed25519-signed** bundle of production prompts + automated evaluation cases. You run the benchmark locally against your own **Ollama** models (`ttft_ms`, `tpot_ms`, `tok/s`, and 0–1 rubric scoring) before trusting a single line — and nothing ever leaves your machine.

---

## Why Teams & Local-AI Builders Use It

- **Cryptographically Signed (Ed25519 + SHA-256):** Every pack's metadata, prompts, and eval cases are hashed canonically (`BTreeMap`) and verified by `verify_pack` before loading. Tampered packs or mismatched author keys are rejected outright.
- **Local-First Benchmarking (Ollama):** Measure real quality and speed (`TTFT`, `TPOT`, `tokens/sec`, pass rate) on your own GPU/CPU — zero cloud API keys, zero telemetry.
- **Native Desktop Speed (Tauri 2 + Rust):** Lightweight Rust core (`pack.rs`, `eval.rs`, `registry.rs`, `store.rs`) paired with a fast Vite + TypeScript UI.
- **Zero-Trust Paid Delivery:** Free starter packs ship via GitHub Pages; paid packs live in a **private Cloudflare R2 bucket** and unlock via 15-minute AWS SigV4 pre-signed URLs minted only after verified Stripe webhooks.

---

## Featured Packs

All 10 seed packs in the [public registry](https://earnerbaymalay.github.io/promptpack-index/index.json) carry verified 128-char Ed25519 signatures.

### Pro Packs (Private R2 · One-Time Purchase)

| Pack | What It Solves | Price |
| :--- | :--- | :---: |
| **Security Analysis Pack** | OWASP Top 10, CWE mapping, and structured vulnerability reviews for real codebases | **$9.99** |
| **Threat Modeling Assistant** | STRIDE, PASTA, and attack tree generation with MITRE ATT&CK mapping | **$14.99** |
| **Legacy Code Modernization** | Strangler-fig plans, safe refactoring sequences, and technical-debt reduction | **$19.99** |

### Free Starter Packs (Instant Download · $0)

| Pack | Focus |
| :--- | :--- |
| **Code Review Expert** | Security, performance, and maintainability reviews across Rust, TypeScript, Python, and Go |
| **Rust Performance Optimization** | Zero-cost abstractions, SIMD, async patterns, memory layout, and profiling |
| **API Design & OpenAPI Spec** | OpenAPI 3.1 generation, REST/gRPC design, contract testing, and governance |
| **CI/CD Pipeline Generator** | GitHub Actions, GitLab CI, Azure Pipelines, and CircleCI with caching & security gates |
| **Database Migration Planner** | Zero-downtime migrations, rollback plans, and validation for PostgreSQL, MySQL, SQLite |
| **Incident Response Playbook** | SRE runbooks for outages, security incidents, data loss, and postmortems |
| **Technical Writing Assistant** | Crisp API docs, tutorials, and developer guides without fluff |

---

## Trust & Delivery Architecture

```mermaid
flowchart LR
  Creator["Creator (sign-pack)"] -->|"Ed25519 Sign"| Registry["promptpack-index\n(GitHub Pages)"]
  Creator -->|"Paid .promptpack"| R2["Private Cloudflare R2"]
  Buyer["PromptPack Desktop\n(Tauri 2 + Rust)"] -->|"Fetch & Verify Sig"| Registry
  Buyer -->|"Stripe Checkout"| Worker["Cloudflare Worker\n(HMAC Verify + 15m SigV4)"]
  Worker -->|"Pre-Signed URL"| R2
  Buyer -->|"Local Eval (TTFT / tok/s)"| Ollama["Local Ollama\n(100% Offline)"]
```

---

## Quick Start

### 1. Check Prerequisites

| Tool | Version | Used For |
| :--- | :--- | :--- |
| **Node.js** | 20+ | Frontend build (Vite + TypeScript) |
| **Rust (`cargo`)** | 1.75+ | Tauri 2 backend, `sign-pack`, `eval-pack` |
| **Ollama** | Any *(optional)* | Running local A/B pack evaluations |
| **Tauri 2 libs** | OS native | WebView2 (Windows) / webkit2gtk (Linux) |

Run the guided prerequisite check (checks your OS and prints exact install commands):

```bash
node scripts/prereqs.mjs --check
```

### 2. Build & Launch

```bash
# macOS / Linux
./dev.sh          # Dev mode (Vite + Tauri)
./build.sh        # Production build

# Windows
.\dev.cmd
.\build.cmd
```

### 3. Benchmark Any Pack from the CLI

```bash
cargo run --manifest-path src-tauri/Cargo.toml --bin eval-pack -- \
  ./packs/code-review-expert.promptpack --model qwen2.5-coder:7b
```

Eval metrics (`ttft_ms`, `tpot_ms`, `tokens_per_sec`, rubric score) are saved locally to `<palexus-brain data dir>/promptpack/evals.jsonl` and appear immediately in the desktop app's eval history.

---

## Ship Your Own `.promptpack`

Creators keep full cryptographic authorship over their packs using the bundled `sign-pack` CLI (see [docs/CREATOR_ONBOARDING.md](docs/CREATOR_ONBOARDING.md)):

```bash
cd src-tauri
cargo run --bin sign-pack -- keygen                      # generates local Ed25519 key (never commit)
cargo run --bin sign-pack -- sign ../packs/*.promptpack  # signs metadata + prompts + evals
cargo run --bin sign-pack -- verify ../packs/*.promptpack
cargo run --bin sign-pack -- index \
  --out ../public/index.json \
  --base-url https://earnerbaymalay.github.io/promptpack-index/packs \
  ../packs/*.promptpack
```

---

## Project Layout

| Path | Responsibility |
| :--- | :--- |
| `src/` | Modular Vite + TypeScript storefront & desktop views (`state.ts` + views) |
| `src-tauri/src/pack.rs` | `.promptpack` canonical serialization, Ed25519 verification, folder watcher |
| `src-tauri/src/eval.rs` | Local Ollama evaluation runner, judge scoring, latency/throughput telemetry |
| `src-tauri/src/registry.rs` | Registry index fetching, pack downloads, and submissions |
| `src-tauri/src/store.rs` | Local config & eval history persistence (zero client-side Stripe secrets) |
| `workers/fulfillment/` | Cloudflare Edge Worker for Stripe webhooks + 15-min private R2 pre-signed URLs |
| `packs/` & `public/index.json` | 10 signed seed packs and registry catalog mirror |

---

## License

Licensed under the [Apache License 2.0](LICENSE). You may use, modify, and redistribute this project — including commercially — provided you keep the copyright notice and [NOTICE](NOTICE) file, credit `earnerbaymalay`, and state any changes made. The **PromptPack Marketplace** name and branding are not licensed for derivative products; paid `.promptpack` bundles remain proprietary outside this repository.
