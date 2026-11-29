import type { EvalConfig, PackMetadata, PromptContent, PromptPack } from './types';

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  if (clean.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(clean)) {
    throw new Error('Invalid hex string');
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fmtFloat(n: number): string {
  return Number.isInteger(n) ? n.toFixed(1) : String(n);
}

function sortKeys(obj: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of Object.keys(obj).sort()) {
    out[k] = obj[k];
  }
  return out;
}

function serializeMetadata(m: PackMetadata): string {
  return JSON.stringify({
    id: m.id,
    name: m.name,
    version: m.version,
    author: m.author,
    author_pubkey: m.author_pubkey,
    description: m.description,
    tags: m.tags,
    created_at: m.created_at,
    updated_at: m.updated_at,
    license: m.license,
    homepage: m.homepage ?? null,
    repository: m.repository ?? null,
  });
}

function serializePrompt(p: PromptContent): string {
  const vars: Record<string, unknown> = {};
  for (const k of Object.keys(p.variables || {}).sort()) {
    const v = p.variables[k];
    vars[k] = {
      type: v.type,
      description: v.description,
      required: v.required,
      default: v.default ?? null,
      enum_values: v.enum_values ?? null,
    };
  }
  return JSON.stringify({
    system: p.system,
    user_template: p.user_template,
    few_shot: (p.few_shot || []).map((fs) => ({
      input: sortKeys(fs.input || {}),
      output: fs.output,
    })),
    variables: vars,
  });
}

function serializeEval(e: EvalConfig): string {
  const cases = (e.test_cases || [])
    .map((tc) =>
      JSON.stringify({
        name: tc.name,
        input: sortKeys(tc.input || {}),
        expected_output: tc.expected_output ?? null,
        criteria: tc.criteria || [],
      }),
    )
    .join(',');
  const metrics = (e.metrics || [])
    .map(
      (m) =>
        `{"name":${JSON.stringify(m.name)},"weight":${fmtFloat(m.weight)},"threshold":${fmtFloat(m.threshold)}}`,
    )
    .join(',');
  return `{"test_cases":[${cases}],"metrics":[${metrics}],"judge_model":${JSON.stringify(e.judge_model)},"threshold":${fmtFloat(e.threshold)}}`;
}

export async function sha256Bytes(data: Uint8Array): Promise<Uint8Array> {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return new Uint8Array(digest);
}

export async function computePackId(publicKeyHex: string, name: string): Promise<string> {
  const enc = new TextEncoder();
  const digest = await sha256Bytes(enc.encode(`${publicKeyHex}:${name}`));
  return bytesToHex(digest.slice(0, 8));
}

export async function computeSigningDigest(pack: PromptPack): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const mBytes = enc.encode(serializeMetadata(pack.metadata));
  const pBytes = enc.encode(serializePrompt(pack.prompt));
  const eBytes = enc.encode(serializeEval(pack.eval));
  const combined = new Uint8Array(mBytes.length + pBytes.length + eBytes.length);
  combined.set(mBytes, 0);
  combined.set(pBytes, mBytes.length);
  combined.set(eBytes, mBytes.length + pBytes.length);
  return sha256Bytes(combined);
}

export async function verifyPackWebCrypto(pack: PromptPack): Promise<void> {
  if (!pack.signature || pack.signature.algorithm !== 'ed25519') {
    throw new Error(`Unsupported signature algorithm '${pack.signature?.algorithm ?? 'none'}'`);
  }
  const keyBytes = hexToBytes(pack.signature.public_key);
  if (keyBytes.length !== 32) {
    throw new Error('Invalid public key length (expected 32 bytes)');
  }
  const sigBytes = hexToBytes(pack.signature.signature);
  if (sigBytes.length !== 64) {
    throw new Error('Invalid signature length (expected 64 bytes)');
  }
  if (pack.metadata.author_pubkey !== pack.signature.public_key) {
    throw new Error('metadata.author_pubkey does not match the signing key');
  }
  const expectedId = await computePackId(pack.signature.public_key, pack.metadata.name);
  if (pack.metadata.id !== expectedId) {
    throw new Error(`Pack id mismatch: expected ${expectedId}, got ${pack.metadata.id}`);
  }

  const digest = await computeSigningDigest(pack);
  const rawKey = new Uint8Array(keyBytes.byteLength);
  rawKey.set(keyBytes);
  const rawSig = new Uint8Array(sigBytes.byteLength);
  rawSig.set(sigBytes);
  const rawDigest = new Uint8Array(digest.byteLength);
  rawDigest.set(digest);

  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    rawKey.buffer,
    { name: 'Ed25519' },
    false,
    ['verify'],
  );
  const valid = await crypto.subtle.verify(
    { name: 'Ed25519' },
    cryptoKey,
    rawSig.buffer,
    rawDigest.buffer,
  );
  if (!valid) {
    throw new Error('Ed25519 cryptographic signature verification failed');
  }
}

export async function generateDownloadTokenBrowser(sessionId: string, packId: string): Promise<string> {
  const enc = new TextEncoder();
  const secret = enc.encode('dev-secret-change-in-production');
  const key = await crypto.subtle.importKey(
    'raw',
    secret,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', key, enc.encode(`${sessionId}:${packId}`));
  return `${sessionId}:${bytesToHex(new Uint8Array(mac))}`;
}

export async function verifyDownloadTokenBrowser(token: string, packId: string): Promise<boolean> {
  const parts = token.trim().split(':');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
  const expected = await generateDownloadTokenBrowser(parts[0], packId);
  return token.trim() === expected;
}

export function generateRandomHex(byteLength: number): string {
  const arr = new Uint8Array(byteLength);
  crypto.getRandomValues(arr);
  return bytesToHex(arr);
}
