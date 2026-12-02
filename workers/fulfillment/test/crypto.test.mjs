import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createR2PresignedGetUrl,
  hmacSha256Hex,
  mintDownloadToken,
  verifyDownloadToken,
  verifyStripeWebhookSignature,
} from '../src/crypto.ts';

test('verifyStripeWebhookSignature accepts valid signature within replay window', async () => {
  const payload = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed' });
  const secret = 'test-webhook-signing-secret';
  const now = 1764660000;
  const sig = await hmacSha256Hex(secret, `${now}.${payload}`);
  const header = `t=${now},v1=${sig}`;

  assert.equal(await verifyStripeWebhookSignature(payload, header, secret, now + 60), true);
  assert.equal(await verifyStripeWebhookSignature(payload + ' ', header, secret, now + 60), false);
  assert.equal(await verifyStripeWebhookSignature(payload, header, secret, now + 600), false);
});

test('mintDownloadToken and verifyDownloadToken enforce pack binding and 15-min expiry', async () => {
  const secret = 'test-download-signing-secret';
  const now = 1764660000;
  const { token, expiresAt } = await mintDownloadToken('cs_test_1', 'pack_abc', secret, 900, now);

  assert.equal(expiresAt, now + 900);
  const ok = await verifyDownloadToken(token, 'pack_abc', secret, now + 300);
  assert.equal(ok.valid, true);
  assert.equal(ok.sessionId, 'cs_test_1');

  const wrongPack = await verifyDownloadToken(token, 'pack_other', secret, now + 300);
  assert.equal(wrongPack.valid, false);

  const expired = await verifyDownloadToken(token, 'pack_abc', secret, now + 901);
  assert.equal(expired.valid, false);
});

test('createR2PresignedGetUrl produces a valid 15-minute AWS SigV4 R2 URL', async () => {
  const url = await createR2PresignedGetUrl({
    accountId: '0123456789abcdef0123456789abcdef',
    bucket: 'promptpack-paid-packs',
    objectKey: 'packs/477dc76230956dc0.promptpack',
    accessKeyId: 'AKIAEXAMPLEKEYID',
    secretAccessKey: 'example-r2-secret-key',
    expiresSeconds: 900,
    now: new Date('2026-12-02T00:00:00.000Z'),
  });

  const parsed = new URL(url);
  assert.equal(parsed.hostname, '0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com');
  assert.equal(parsed.pathname, '/promptpack-paid-packs/packs/477dc76230956dc0.promptpack');
  assert.equal(parsed.searchParams.get('X-Amz-Algorithm'), 'AWS4-HMAC-SHA256');
  assert.equal(parsed.searchParams.get('X-Amz-Expires'), '900');
  assert.equal(parsed.searchParams.get('X-Amz-Date'), '20261202T000000Z');
  assert.match(parsed.searchParams.get('X-Amz-Signature') ?? '', /^[0-9a-f]{64}$/);
});
