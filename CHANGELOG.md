# Changelog

All notable changes to this project are documented here.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.0.0/); versioning: [SemVer](https://semver.org/spec/v2.0.0.html).

## [0.1.0] — 2026-11-28
### Added
- Tauri 2 + Rust + Vite/TypeScript app scaffold (Nocta theme UI)
- `.promptpack` spec with Ed25519 signature verification
- Local eval runner against Ollama (latency, tokens/sec)
- Registry index (`public/index.json`) and 10 seed packs
- Tauri build script, capabilities, and icon; CI workflow; Dependabot config
- Stripe Checkout integration for paid packs and webhook verification using direct HTTP calls
### Changed
- `tauri.conf.json` migrated to Tauri v2 syntax
### Fixed
- Tauri v2 build configuration (fixed `default-run`, `clipboard-manager`, and `capabilities`)
- Vite build outDir corrected to `dist/`
- Clipboard permissions fixed to use `clipboard-manager` plugin
### Removed
- Build output (`src-tauri/target/`) and `node_modules/` from version control
