# PromptPack Marketplace

Local-first desktop app for buying, verifying, and evaluating **prompt packs**: signed bundles of prompts you can benchmark against your own local models before you trust them.

Built with Tauri 2 (Rust core) and a Vite + TypeScript frontend. Evaluation runs through a local Ollama server; nothing leaves your machine.

## What's here

| Path | Purpose |
|------|---------|
| `src-tauri/src/pack.rs` | `.promptpack` format: create, verify (Ed25519), extract; watch a packs folder |
| `src-tauri/src/eval.rs` | Runs a pack's eval cases on a local model; a judge model scores each answer against its criteria; TTFT/TPOT/tok/s from Ollama |
| `src-tauri/src/registry.rs` | Fetch the registry `index.json`, download and submit packs |
| `src-tauri/src/store.rs` | App config, eval history, installed packs |
| `src/` | Frontend (Vite + TypeScript) |
| `workers/fulfillment/` | Cloudflare Worker for server-side Stripe Checkout, webhook verification, and 15-min pre-signed private R2 delivery |
| `packs/` | 10 signed seed packs (code review, security analysis, threat modeling, Rust perf, ...) |
| `public/index.json` | Registry index mirror (real Ed25519 signatures; paid pack URLs omitted) |

## `.promptpack` format

A JSON document with `metadata` (id, name, version, author, tags, license), the prompts, eval cases, and a `signature` block: an Ed25519 signature over SHA-256 of the metadata, prompt and eval sections. `verify_pack` rejects a pack if the signature doesn't verify, if `metadata.author_pubkey` isn't the signing key, or if `metadata.id` isn't the first 16 hex chars of `sha256("<pubkey>:<name>")`.

### Signing packs (creators)

```bash
cd src-tauri
cargo run --bin sign-pack -- keygen                 # once; key saved to %APPDATA%\promptpack\creator.key
cargo run --bin sign-pack -- sign ../packs/*.promptpack
cargo run --bin sign-pack -- verify ../packs/*.promptpack
cargo run --bin sign-pack -- index --out ../public/index.json --base-url https://earnerbaymalay.github.io/promptpack-index/packs ../packs/*.promptpack
```

Then copy `packs/` and `public/index.json` into the `promptpack-index` repo, which GitHub Pages serves. Back up `creator.key`; never commit it.

## Build

### Prerequisites

| Tool | Version | Needed for |
| --- | --- | --- |
| Node.js | 20+ | frontend build |
| Rust (cargo) | 1.75+ | Tauri backend, `eval-pack`, `sign-pack` |
| Git | any | fetching the shared crates |
| [Ollama](https://ollama.com) | any (optional) | local pack evals |
| [Tauri 2 system libs](https://v2.tauri.app/start/prerequisites/) | - | WebView2 (Windows), webkit2gtk (Linux) |

Run `node scripts/prereqs.mjs` for a guided check: it reports what is missing, shows the exact install command for your OS and asks before running it (`--check` for report-only, `--yes` to accept all). `build.sh` / `build.cmd` run it automatically. Nothing else needs to exist on your machine: build from any directory, no sibling repos required.

```bash
./build.sh        # install deps + build (build.cmd on Windows)
./dev.sh          # dev mode: Vite + Tauri (dev.cmd on Windows)
```

Ollama host, default model and temperature come from the shared **palexus-brain** config (`palexus-brain config show`; override with e.g. `PALEXUS_BRAIN_INFERENCE__DEFAULT_MODEL=qwen3.5:2b`).

Shared Rust crates (`ollama-client` and `palexus-brain-schema`) are fetched directly from [earnerbaymalay/palexus-shared](https://github.com/earnerbaymalay/palexus-shared).

### Evaluate a pack from the terminal

```bash
cargo run --bin eval-pack -- ./packs/code-review-expert.promptpack [--model qwen2.5-coder:7b]
```

Results are appended to `<palexus-brain data dir>/promptpack/evals.jsonl` (shown in the app's eval history).

## Status

Phase 1 of the master plan. Done: pack spec, Ed25519 signing/verification (`sign-pack`), local Ollama eval runner (`eval-pack`), registry index with real Ed25519 signatures, Cloudflare Edge Fulfillment Worker + private R2 delivery (`workers/fulfillment/`), CI security/quality gates, and creator onboarding docs (`docs/CREATOR_ONBOARDING.md`). Next: modularize `src/main.ts` and publish the web catalog storefront.

## License

Licensed under the [Apache License 2.0](LICENSE). You may use, modify and redistribute this project, including commercially, provided you keep the copyright notice and the [NOTICE](NOTICE) file, credit the original project and author (earnerbaymalay), and state any changes you made. The name "PromptPack Marketplace" and related branding are not licensed for use as the name of a derivative product.

If you build on PromptPack Marketplace, please link to https://github.com/earnerbaymalay/promptpack-marketplace in your README or credits screen.

