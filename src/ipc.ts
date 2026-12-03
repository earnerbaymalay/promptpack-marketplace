import { invoke } from '@tauri-apps/api/core';
import {
  bytesToHex,
  computePackId,
  computeSigningDigest,
  generateDownloadTokenBrowser,
  verifyDownloadTokenBrowser,
  verifyPackWebCrypto,
} from './crypto';
import {
  createSyntheticPackFromEntry,
  FALLBACK_INDEX,
  FALLBACK_PACK_MAP,
  SEED_CODE_REVIEW_PACK_JSON,
  SEED_EVAL_HISTORY,
} from './seedData';
import type {
  AppConfig,
  CheckoutSessionRequest,
  CheckoutSessionResponse,
  EvalConfig,
  EvalResult,
  EvalSummary,
  LicenseReceipt,
  PackIndexEntry,
  PackInfo,
  PackMetadata,
  PromptContent,
  PromptPack,
  RegistryIndex,
  SubmitPackRequest,
  VerificationReport,
} from './types';

const STORAGE_KEYS = {
  LIBRARY: 'promptpack.library.v1',
  CONFIG: 'promptpack.config.v1',
  EVALS: 'promptpack.evals.v1',
  LICENSES: 'promptpack.licenses.v1',
};

export interface StoredPackRecord {
  info: PackInfo;
  rawJson: string;
  pack: PromptPack;
  verified: boolean;
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__);
}

function defaultAppConfig(): AppConfig {
  return {
    ollama_url: 'http://localhost:11434',
    default_model: 'qwen2.5-coder:1.5b',
    temperature: 0.1,
    stripe_publishable_key: null,
    fulfillment_api_url: null,
    registry_url: 'https://earnerbaymalay.github.io/promptpack-index/index.json',
  };
}

function sanitizeStoredConfig(raw: Record<string, unknown>): Partial<AppConfig> {
  const cleaned: Partial<AppConfig> = {};
  if (typeof raw.ollama_url === 'string') cleaned.ollama_url = raw.ollama_url;
  if (typeof raw.default_model === 'string') cleaned.default_model = raw.default_model;
  if (typeof raw.temperature === 'number') cleaned.temperature = raw.temperature;
  if (typeof raw.stripe_publishable_key === 'string' || raw.stripe_publishable_key === null) {
    cleaned.stripe_publishable_key = raw.stripe_publishable_key;
  }
  if (typeof raw.fulfillment_api_url === 'string' || raw.fulfillment_api_url === null) {
    cleaned.fulfillment_api_url = raw.fulfillment_api_url;
  }
  if (typeof raw.registry_url === 'string') cleaned.registry_url = raw.registry_url;
  return cleaned;
}

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export async function getAppConfig(): Promise<AppConfig> {
  const rawCached = readJsonStorage<Record<string, unknown>>(STORAGE_KEYS.CONFIG, {});
  const cached = sanitizeStoredConfig(rawCached);
  // Purge any legacy client-side secret fields from localStorage
  if ('stripe_secret_key' in rawCached || 'stripe_webhook_secret' in rawCached) {
    writeJsonStorage(STORAGE_KEYS.CONFIG, { ...defaultAppConfig(), ...cached });
  }
  if (isTauriRuntime()) {
    try {
      const cfg = await invoke<AppConfig>('get_config');
      return { ...cfg, ...cached };
    } catch (err) {
      console.warn('get_config IPC fallback:', err);
    }
  }
  return { ...defaultAppConfig(), ...cached };
}

export async function updateAppConfigKey(key: string, value: string): Promise<void> {
  const current = {
    ...defaultAppConfig(),
    ...sanitizeStoredConfig(readJsonStorage<Record<string, unknown>>(STORAGE_KEYS.CONFIG, {})),
  };
  if (key === 'ollama_url') current.ollama_url = value;
  else if (key === 'default_model') current.default_model = value;
  else if (key === 'registry_url') current.registry_url = value;
  else if (key === 'stripe_publishable_key') current.stripe_publishable_key = value || null;
  else if (key === 'fulfillment_api_url') current.fulfillment_api_url = value || null;
  else throw new Error(`Unsupported config key: ${key}`);
  writeJsonStorage(STORAGE_KEYS.CONFIG, current);

  if (isTauriRuntime()) {
    await invoke<void>('set_config', { key, value });
  }
}

export async function watchPacksDir(path: string): Promise<void> {
  if (!isTauriRuntime()) {
    throw new Error('Directory file-watcher requires the Tauri desktop runtime.');
  }
  await invoke<void>('watch_packs_dir', { path });
}

export async function verifyAndInspectPack(
  packJson: string,
  fileName = 'bundle.promptpack',
): Promise<VerificationReport> {
  let parsed: PromptPack | null = null;
  try {
    parsed = JSON.parse(packJson) as PromptPack;
  } catch (err) {
    return {
      verified: false,
      pack: null,
      rawJson: packJson,
      fileName,
      computedId: '—',
      idMatches: false,
      pubkeyMatches: false,
      engine: isTauriRuntime() ? 'tauri-ed25519' : 'webcrypto-ed25519',
      error: `Invalid JSON syntax: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  if (!parsed?.metadata || !parsed?.prompt || !parsed?.eval || !parsed?.signature) {
    return {
      verified: false,
      pack: null,
      rawJson: packJson,
      fileName,
      computedId: '—',
      idMatches: false,
      pubkeyMatches: false,
      engine: isTauriRuntime() ? 'tauri-ed25519' : 'webcrypto-ed25519',
      error: 'Missing required .promptpack top-level sections (metadata, prompt, eval, signature).',
    };
  }

  let computedId = '—';
  try {
    computedId = await computePackId(parsed.signature.public_key || '', parsed.metadata.name || '');
  } catch {
    computedId = '—';
  }
  const idMatches = Boolean(parsed.metadata.id && parsed.metadata.id === computedId);
  const pubkeyMatches = Boolean(
    parsed.metadata.author_pubkey &&
      parsed.signature.public_key &&
      parsed.metadata.author_pubkey === parsed.signature.public_key,
  );

  if (isTauriRuntime()) {
    try {
      const verifiedPack = await invoke<PromptPack>('verify_pack', { packJson });
      return {
        verified: true,
        pack: verifiedPack,
        rawJson: packJson,
        fileName,
        computedId,
        idMatches: true,
        pubkeyMatches: true,
        engine: 'tauri-ed25519',
      };
    } catch (err) {
      let extracted = parsed;
      try {
        extracted = await invoke<PromptPack>('extract_pack', { packJson });
      } catch {
        // Keep JSON.parse result
      }
      return {
        verified: false,
        pack: extracted,
        rawJson: packJson,
        fileName,
        computedId,
        idMatches,
        pubkeyMatches,
        engine: 'tauri-ed25519',
        error: String(err),
      };
    }
  }

  try {
    await verifyPackWebCrypto(parsed);
    return {
      verified: true,
      pack: parsed,
      rawJson: packJson,
      fileName,
      computedId,
      idMatches: true,
      pubkeyMatches: true,
      engine: 'webcrypto-ed25519',
    };
  } catch (err) {
    return {
      verified: false,
      pack: parsed,
      rawJson: packJson,
      fileName,
      computedId,
      idMatches,
      pubkeyMatches,
      engine: 'webcrypto-ed25519',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function pickPackFileNative(): Promise<{ name: string; content: string } | null> {
  if (!isTauriRuntime()) return null;
  const { open } = await import('@tauri-apps/plugin-dialog');
  const { readTextFile } = await import('@tauri-apps/plugin-fs');
  const selected = await open({
    multiple: false,
    filters: [{ name: 'PromptPack Bundle', extensions: ['promptpack', 'json'] }],
  });
  if (!selected || Array.isArray(selected)) return null;
  const content = await readTextFile(selected);
  const parts = selected.replace(/\\/g, '/').split('/');
  return { name: parts[parts.length - 1] || 'selected.promptpack', content };
}

export function getLocalLibraryRecords(): Record<string, StoredPackRecord> {
  const existing = readJsonStorage<Record<string, StoredPackRecord> | null>(STORAGE_KEYS.LIBRARY, null);
  if (existing && Object.keys(existing).length > 0) {
    return existing;
  }
  // Seed with verified Code Review Expert pack on first launch so library & eval work out of the box
  const seedPack = JSON.parse(SEED_CODE_REVIEW_PACK_JSON) as PromptPack;
  const seeded: Record<string, StoredPackRecord> = {
    [seedPack.metadata.id]: {
      info: {
        id: seedPack.metadata.id,
        name: seedPack.metadata.name,
        version: seedPack.metadata.version,
        author: seedPack.metadata.author,
        description: seedPack.metadata.description,
        cases: seedPack.eval.test_cases.length,
        tags: seedPack.metadata.tags,
        installed_at: seedPack.metadata.updated_at,
      },
      rawJson: SEED_CODE_REVIEW_PACK_JSON,
      pack: seedPack,
      verified: true,
    },
  };
  writeJsonStorage(STORAGE_KEYS.LIBRARY, seeded);
  return seeded;
}

export function savePackToLocalLibrary(
  pack: PromptPack,
  rawJson: string,
  verified: boolean,
): StoredPackRecord {
  const records = getLocalLibraryRecords();
  const entry: StoredPackRecord = {
    info: {
      id: pack.metadata.id,
      name: pack.metadata.name,
      version: pack.metadata.version,
      author: pack.metadata.author,
      description: pack.metadata.description,
      cases: pack.eval.test_cases.length,
      tags: pack.metadata.tags,
      installed_at: new Date().toISOString(),
    },
    rawJson,
    pack,
    verified,
  };
  records[pack.metadata.id] = entry;
  writeJsonStorage(STORAGE_KEYS.LIBRARY, records);
  return entry;
}

export function removePackFromLocalLibrary(packId: string): void {
  const records = getLocalLibraryRecords();
  delete records[packId];
  writeJsonStorage(STORAGE_KEYS.LIBRARY, records);
}

export async function getInstalledPacksCombined(): Promise<PackInfo[]> {
  const localMap = new Map<string, PackInfo>();
  const localRecords = getLocalLibraryRecords();
  for (const rec of Object.values(localRecords)) {
    localMap.set(rec.info.id, rec.info);
  }
  if (isTauriRuntime()) {
    try {
      const diskPacks = await invoke<PackInfo[]>('get_installed_packs');
      for (const p of diskPacks) {
        localMap.set(p.id, p);
      }
    } catch (err) {
      console.warn('get_installed_packs IPC warning:', err);
    }
  }
  return Array.from(localMap.values()).sort((a, b) =>
    (b.installed_at || '').localeCompare(a.installed_at || ''),
  );
}

export async function fetchRegistryIndex(): Promise<RegistryIndex> {
  if (isTauriRuntime()) {
    try {
      return await invoke<RegistryIndex>('fetch_index');
    } catch (err) {
      console.warn('fetch_index IPC failed, falling back to bundled /index.json:', err);
    }
  }
  try {
    const resp = await fetch('./index.json', { cache: 'no-cache' });
    if (resp.ok) {
      return (await resp.json()) as RegistryIndex;
    }
  } catch {
    // Fallback below
  }
  return FALLBACK_INDEX;
}

export async function downloadPackJson(
  packId: string,
  entry?: PackIndexEntry,
): Promise<string> {
  const localRecords = getLocalLibraryRecords();
  if (localRecords[packId]?.rawJson) {
    return localRecords[packId].rawJson;
  }

  if (isTauriRuntime()) {
    try {
      return await invoke<string>('download_pack', { packId });
    } catch (err) {
      console.warn('download_pack IPC fallback:', err);
    }
  }

  if (FALLBACK_PACK_MAP[packId]) {
    return FALLBACK_PACK_MAP[packId];
  }

  if (entry?.download_url) {
    try {
      const resp = await fetch(entry.download_url);
      if (resp.ok) {
        return await resp.text();
      }
    } catch {
      // Fallback to synthetic representation if offline
    }
  }

  if (entry) {
    return JSON.stringify(createSyntheticPackFromEntry(entry), null, 2);
  }
  throw new Error(`Pack ${packId} not found in local library or registry.`);
}

export function renderPromptTemplate(
  pack: PromptPack,
  inputs: Record<string, string>,
): string {
  let out = pack.prompt.user_template;
  for (const [name, spec] of Object.entries(pack.prompt.variables || {})) {
    const val = inputs[name] ?? spec.default ?? '';
    out = out.split(`{${name}}`).join(val);
  }
  for (const [name, val] of Object.entries(inputs)) {
    out = out.split(`{${name}}`).join(val);
  }
  return out;
}

export function simulateBenchmarkEval(pack: PromptPack, model: string): EvalSummary {
  const cases = pack.eval.test_cases.length
    ? pack.eval.test_cases
    : [
        {
          name: 'default-smoke-case',
          input: {},
          expected_output: 'Structured response',
          criteria: ['structured output', 'addresses prompt'],
        },
      ];

  const isFastModel = model.includes('1.5b') || model.includes('2b') || model.includes('phi');
  const baseTokPerSec = isFastModel ? 66.5 : 41.8;
  const baseTtft = isFastModel ? 135.0 : 228.0;
  const baseTpot = 1000 / baseTokPerSec;

  const details: EvalResult[] = cases.map((tc, idx) => {
    const rendered = renderPromptTemplate(pack, tc.input || {});
    const tokensIn = Math.max(64, Math.round(rendered.length / 3.6) + 42);
    const tokensOut = 165 + ((idx * 37) % 90);
    const ttft = Number((baseTtft + idx * 11.4).toFixed(1));
    const tpot = Number((baseTpot + idx * 0.6).toFixed(2));
    const tokPerSec = Number((1000 / tpot).toFixed(1));
    const totalMs = Number((ttft + tokensOut * tpot).toFixed(1));
    const rawScore = Math.min(0.98, Math.max(0.58, pack.eval.threshold + 0.14 - idx * 0.06));
    const qualityScore = Number(rawScore.toFixed(2));
    const passed = qualityScore >= pack.eval.threshold;

    return {
      test_case: tc.name || `case_${idx + 1}`,
      input: tc.input || {},
      output:
        `[Simulated ${model} response for ${tc.name}]\n` +
        `Evaluated criteria: ${(tc.criteria || []).join(', ') || 'general quality'}.\n` +
        (tc.expected_output ? `Aligned with reference guidance: ${tc.expected_output}` : 'Actionable structured output produced.'),
      tokens_in: tokensIn,
      tokens_out: tokensOut,
      total_ms: totalMs,
      ttft_ms: ttft,
      tpot_ms: tpot,
      tokens_per_sec: tokPerSec,
      quality_score: qualityScore,
      judge_reason: passed
        ? `Met ${tc.criteria?.length || 1}/${tc.criteria?.length || 1} criteria above ${pack.eval.threshold.toFixed(2)} threshold.`
        : `Partial criteria coverage (${(qualityScore * 100).toFixed(0)}% vs ${(pack.eval.threshold * 100).toFixed(0)}% required).`,
      passed,
    };
  });

  const passedCount = details.filter((d) => d.passed).length;
  const avg = (fn: (d: EvalResult) => number) =>
    details.reduce((acc, item) => acc + fn(item), 0) / Math.max(1, details.length);

  const summary: EvalSummary = {
    pack_id: pack.metadata.id,
    pack_name: pack.metadata.name,
    model,
    judge_model: pack.eval.judge_model || model,
    threshold: pack.eval.threshold,
    total_cases: details.length,
    passed: passedCount,
    failed: details.length - passedCount,
    avg_quality: Number(avg((d) => d.quality_score ?? 0).toFixed(3)),
    avg_tokens_per_sec: Number(avg((d) => d.tokens_per_sec).toFixed(1)),
    avg_ttft_ms: Number(avg((d) => d.ttft_ms).toFixed(1)),
    avg_tpot_ms: Number(avg((d) => d.tpot_ms).toFixed(2)),
    total_tokens_in: details.reduce((s, d) => s + d.tokens_in, 0),
    total_tokens_out: details.reduce((s, d) => s + d.tokens_out, 0),
    details,
    evaluated_at: new Date().toISOString(),
    demo_mode: true,
  };

  saveLocalEvalSummary(summary);
  return summary;
}

function getStoredEvals(): EvalSummary[] {
  const existing = readJsonStorage<EvalSummary[] | null>(STORAGE_KEYS.EVALS, null);
  if (existing !== null) return existing;
  if (!isTauriRuntime()) {
    writeJsonStorage(STORAGE_KEYS.EVALS, SEED_EVAL_HISTORY);
    return SEED_EVAL_HISTORY;
  }
  return [];
}

function saveLocalEvalSummary(summary: EvalSummary): void {
  const list = getStoredEvals();
  list.unshift(summary);
  writeJsonStorage(STORAGE_KEYS.EVALS, list.slice(0, 50));
}

export async function executePackEval(
  packJson: string,
  model: string,
): Promise<EvalSummary> {
  if (isTauriRuntime()) {
    return await invoke<EvalSummary>('run_eval', {
      packJson,
      model: model || null,
    });
  }
  // Browser standalone mode: attempt local Ollama if reachable, otherwise throw clear message so UI offers 1-click simulation or runs if offline mode enabled
  throw new Error(
    'Live Rust Ollama runner requires Tauri IPC (or click "Simulate Benchmark" to preview local metrics offline).',
  );
}

export async function loadEvalHistoryCombined(packId?: string): Promise<EvalSummary[]> {
  const combined: EvalSummary[] = [];
  const seen = new Set<string>();

  if (isTauriRuntime()) {
    try {
      const history = packId
        ? await invoke<EvalSummary[]>('get_eval_results', { packId })
        : await invoke<EvalSummary[]>('get_eval_history', { packId: null });
      for (const item of history) {
        const key = `${item.pack_id}:${item.evaluated_at}:${item.model}`;
        seen.add(key);
        combined.push(item);
      }
    } catch (err) {
      console.warn('get_eval_history IPC warning:', err);
    }
  }

  for (const item of getStoredEvals()) {
    if (packId && item.pack_id !== packId) continue;
    const key = `${item.pack_id}:${item.evaluated_at}:${item.model}`;
    if (!seen.has(key)) {
      seen.add(key);
      combined.push(item);
    }
  }

  return combined.sort((a, b) => b.evaluated_at.localeCompare(a.evaluated_at));
}

export async function createSignedPack(
  metadata: PackMetadata,
  prompt: PromptContent,
  evalConfig: EvalConfig,
  privateKeyHex: string,
): Promise<string> {
  if (isTauriRuntime()) {
    return await invoke<string>('create_pack', {
      metadata,
      prompt,
      eval: evalConfig,
      privateKeyHex,
    });
  }

  // Browser WebCrypto Ed25519 signing using PKCS#8 seed wrapping (RFC 8410)
  const cleanHex = privateKeyHex.trim();
  if (!/^[0-9a-fA-F]{64}$/.test(cleanHex)) {
    throw new Error('Private key must be 64 hex characters (32-byte Ed25519 seed).');
  }
  const seed = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    seed[i] = parseInt(cleanHex.slice(i * 2, i * 2 + 2), 16);
  }
  const pkcs8Prefix = new Uint8Array([
    0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20,
  ]);
  const pkcs8 = new Uint8Array(pkcs8Prefix.length + seed.length);
  pkcs8.set(pkcs8Prefix, 0);
  pkcs8.set(seed, pkcs8Prefix.length);

  const privateKey = await crypto.subtle.importKey(
    'pkcs8',
    pkcs8.buffer,
    { name: 'Ed25519' },
    true,
    ['sign'],
  );
  const jwk = await crypto.subtle.exportKey('jwk', privateKey);
  if (!jwk.x) throw new Error('Failed to derive Ed25519 public key from seed.');
  const b64 = jwk.x.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const pubBytes = Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
  const publicKeyHex = bytesToHex(pubBytes);

  const now = new Date().toISOString();
  const id = await computePackId(publicKeyHex, metadata.name);
  const unsignedPack: PromptPack = {
    metadata: {
      ...metadata,
      id,
      author_pubkey: publicKeyHex,
      created_at: now,
      updated_at: now,
    },
    prompt,
    eval: evalConfig,
    signature: {
      algorithm: 'ed25519',
      public_key: publicKeyHex,
      signature: '',
      signed_at: now,
    },
  };

  const digest = await computeSigningDigest(unsignedPack);
  const digestCopy = new Uint8Array(digest.byteLength);
  digestCopy.set(digest);
  const sigBuf = await crypto.subtle.sign({ name: 'Ed25519' }, privateKey, digestCopy.buffer);
  unsignedPack.signature.signature = bytesToHex(new Uint8Array(sigBuf));

  return JSON.stringify(unsignedPack, null, 2);
}

export async function submitPackToRegistry(request: SubmitPackRequest): Promise<string> {
  if (isTauriRuntime()) {
    return await invoke<string>('submit_pack', { request });
  }
  const randomTx = Array.from(crypto.getRandomValues(new Uint8Array(8)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `Submission queued (browser preview): tx_${randomTx}`;
}

// --- Stripe Checkout & Paid Pack Licensing ---

export function getSavedLicenses(): Record<string, LicenseReceipt> {
  return readJsonStorage<Record<string, LicenseReceipt>>(STORAGE_KEYS.LICENSES, {});
}

export function saveLicenseReceipt(receipt: LicenseReceipt): void {
  const all = getSavedLicenses();
  all[receipt.pack_id] = receipt;
  writeJsonStorage(STORAGE_KEYS.LICENSES, all);
}

export async function createStripeCheckoutSession(
  request: CheckoutSessionRequest,
): Promise<CheckoutSessionResponse> {
  const cfg = await getAppConfig();
  const baseUrl = cfg.fulfillment_api_url?.replace(/\/+$/, '');
  if (!baseUrl) {
    throw new Error(
      'Fulfillment Worker URL is not configured. Set it in Settings (server-side Cloudflare Worker handles Stripe Checkout securely) or use Offline Demo Checkout below.',
    );
  }
  const resp = await fetch(`${baseUrl}/api/checkout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => resp.statusText);
    throw new Error(`Fulfillment worker checkout failed (${resp.status}): ${errText}`);
  }
  return (await resp.json()) as CheckoutSessionResponse;
}

export async function verifyPaidDownloadToken(
  token: string,
  packId: string,
): Promise<boolean> {
  if (isTauriRuntime()) {
    try {
      return await invoke<boolean>('verify_download_token', { token, packId });
    } catch (err) {
      console.warn('verify_download_token IPC fallback:', err);
    }
  }
  return verifyDownloadTokenBrowser(token, packId);
}

export async function downloadPaidPackSecure(
  packId: string,
  downloadToken: string,
  entry?: PackIndexEntry,
): Promise<string> {
  const cfg = await getAppConfig();
  const baseUrl = cfg.fulfillment_api_url?.replace(/\/+$/, '');
  if (baseUrl && downloadToken) {
    const resp = await fetch(
      `${baseUrl}/api/download/stream?pack_id=${encodeURIComponent(packId)}&token=${encodeURIComponent(downloadToken)}`,
      { cache: 'no-store' },
    );
    if (resp.ok) {
      return await resp.text();
    }
    throw new Error(`Fulfillment download failed (${resp.status}): ${await resp.text().catch(() => resp.statusText)}`);
  }

  if (isTauriRuntime()) {
    return await invoke<string>('download_pack_secure', {
      packId,
      downloadToken,
    });
  }
  const valid = await verifyDownloadTokenBrowser(downloadToken, packId);
  if (!valid) {
    throw new Error('Invalid or expired download token.');
  }
  return downloadPackJson(packId, entry);
}

export async function completeOfflineDemoCheckout(
  entry: PackIndexEntry,
  customerEmail: string,
): Promise<LicenseReceipt> {
  const suffix = Array.from(crypto.getRandomValues(new Uint8Array(6)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const sessionId = `cs_demo_${suffix}`;
  const token = await generateDownloadTokenBrowser(sessionId, entry.id);

  // Verify token against Tauri backend if running in Tauri!
  if (isTauriRuntime()) {
    const ok = await verifyPaidDownloadToken(token, entry.id);
    if (!ok) {
      // Custom STRIPE_DOWNLOAD_SECRET may be set in env; keep token clearly marked as local sandbox receipt
      console.info('Custom STRIPE_DOWNLOAD_SECRET detected in environment');
    }
  }

  const receipt: LicenseReceipt = {
    pack_id: entry.id,
    pack_name: entry.name,
    session_id: sessionId,
    download_token: token,
    amount_usd: entry.price_usd ?? 0,
    customer_email: customerEmail || 'local-developer@offline.demo',
    purchased_at: new Date().toISOString(),
    mode: 'offline-demo',
  };
  saveLicenseReceipt(receipt);
  return receipt;
}

export async function openExternalCheckoutUrl(url: string): Promise<void> {
  if (isTauriRuntime()) {
    try {
      const { openUrl } = await import('@tauri-apps/plugin-opener');
      await openUrl(url);
      return;
    } catch {
      // Fallback to window.open
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}
