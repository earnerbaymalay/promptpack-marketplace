// Pure Web Crypto helpers for Stripe webhook verification, signed download tokens,
// and AWS SigV4 15-minute pre-signed Cloudflare R2 download URLs.

const encoder = new TextEncoder();

export function toHex(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let out = '';
  for (let i = 0; i < arr.length; i++) {
    out += arr[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function hmacSha256Raw(
  keyBytes: Uint8Array,
  message: string,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return new Uint8Array(sig);
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  return toHex(await hmacSha256Raw(encoder.encode(secret), message));
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(input));
  return toHex(digest);
}

/**
 * Verifies a Stripe `Stripe-Signature` header (`t=<ts>,v1=<hex>`) with 5-minute replay tolerance.
 */
export async function verifyStripeWebhookSignature(
  rawPayload: string,
  signatureHeader: string,
  webhookSecret: string,
  nowUnixSec = Math.floor(Date.now() / 1000),
  toleranceSec = 300,
): Promise<boolean> {
  if (!signatureHeader || !webhookSecret) return false;

  let timestamp = '';
  const v1Sigs: string[] = [];

  for (const part of signatureHeader.split(',')) {
    const trimmed = part.trim();
    if (trimmed.startsWith('t=')) {
      timestamp = trimmed.slice(2);
    } else if (trimmed.startsWith('v1=')) {
      v1Sigs.push(trimmed.slice(3));
    }
  }

  if (!timestamp || v1Sigs.length === 0) return false;
  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum) || Math.abs(nowUnixSec - tsNum) > toleranceSec) {
    return false;
  }

  const expected = await hmacSha256Hex(webhookSecret, `${timestamp}.${rawPayload}`);
  return v1Sigs.some((sig) => constantTimeEqual(sig, expected));
}

/**
 * Mints a time-limited HMAC download token: `<session_id>:<exp_unix>:<hmac_hex>`.
 */
export async function mintDownloadToken(
  sessionId: string,
  packId: string,
  secret: string,
  ttlSeconds = 900,
  nowUnixSec = Math.floor(Date.now() / 1000),
): Promise<{ token: string; expiresAt: number }> {
  const expiresAt = nowUnixSec + ttlSeconds;
  const mac = await hmacSha256Hex(secret, `${sessionId}:${packId}:${expiresAt}`);
  return {
    token: `${sessionId}:${expiresAt}:${mac}`,
    expiresAt,
  };
}

/**
 * Verifies a time-limited HMAC download token.
 */
export async function verifyDownloadToken(
  token: string,
  packId: string,
  secret: string,
  nowUnixSec = Math.floor(Date.now() / 1000),
): Promise<{ valid: boolean; sessionId?: string; expiresAt?: number }> {
  const parts = token.split(':');
  if (parts.length !== 3) return { valid: false };
  const [sessionId, expStr, providedMac] = parts;
  const expiresAt = Number(expStr);
  if (!sessionId || !Number.isFinite(expiresAt) || nowUnixSec > expiresAt) {
    return { valid: false };
  }
  const expectedMac = await hmacSha256Hex(secret, `${sessionId}:${packId}:${expiresAt}`);
  if (!constantTimeEqual(providedMac, expectedMac)) {
    return { valid: false };
  }
  return { valid: true, sessionId, expiresAt };
}

export interface R2PresignOptions {
  accountId: string;
  bucket: string;
  objectKey: string;
  accessKeyId: string;
  secretAccessKey: string;
  expiresSeconds?: number;
  now?: Date;
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/**
 * Generates an AWS Signature Version 4 pre-signed GET URL for a private Cloudflare R2 object.
 * Defaults to 900 seconds (15 minutes).
 */
export async function createR2PresignedGetUrl(opts: R2PresignOptions): Promise<string> {
  const expiresSeconds = opts.expiresSeconds ?? 900;
  const now = opts.now ?? new Date();
  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const amzDate = iso; // YYYYMMDDTHHMMSSZ
  const dateStamp = iso.slice(0, 8); // YYYYMMDD
  const region = 'auto';
  const service = 's3';

  const host = `${opts.accountId}.r2.cloudflarestorage.com`;
  const cleanKey = opts.objectKey.replace(/^\/+/, '');
  const canonicalUri = `/${encodeRfc3986(opts.bucket)}/${cleanKey
    .split('/')
    .map(encodeRfc3986)
    .join('/')}`;
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;

  const queryParams: Array<[string, string]> = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${opts.accessKeyId}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expiresSeconds)],
    ['X-Amz-SignedHeaders', 'host'],
  ];

  const canonicalQuery = queryParams
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .sort()
    .join('&');

  const canonicalHeaders = `host:${host}\n`;
  const canonicalRequest = [
    'GET',
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const hashedCanonicalRequest = await sha256Hex(canonicalRequest);
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    hashedCanonicalRequest,
  ].join('\n');

  const kDate = await hmacSha256Raw(encoder.encode(`AWS4${opts.secretAccessKey}`), dateStamp);
  const kRegion = await hmacSha256Raw(kDate, region);
  const kService = await hmacSha256Raw(kRegion, service);
  const kSigning = await hmacSha256Raw(kService, 'aws4_request');
  const signature = toHex(await hmacSha256Raw(kSigning, stringToSign));

  return `https://${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}
