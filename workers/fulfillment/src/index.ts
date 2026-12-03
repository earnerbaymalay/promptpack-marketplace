import {
  createR2PresignedGetUrl,
  mintDownloadToken,
  verifyDownloadToken,
  verifyStripeWebhookSignature,
} from './crypto';

export interface Env {
  PACKS_BUCKET: R2Bucket;
  LICENSES_KV: KVNamespace;
  REGISTRY_INDEX_URL: string;
  R2_BUCKET_NAME: string;
  STRIPE_SECRET_KEY: string;
  STRIPE_WEBHOOK_SECRET: string;
  DOWNLOAD_SIGNING_SECRET: string;
  R2_ACCOUNT_ID?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
}

interface PackIndexEntry {
  id: string;
  name: string;
  version: string;
  description: string;
  price_usd: number | null;
}

interface RegistryIndex {
  packs: PackIndexEntry[];
}

interface CheckoutRequest {
  pack_id: string;
  success_url: string;
  cancel_url: string;
  customer_email?: string | null;
}

interface FulfillmentRecord {
  session_id: string;
  pack_id: string;
  customer_email: string;
  amount_total_cents: number;
  fulfilled_at: string;
}

const PRESIGN_TTL_SECONDS = 900; // 15 minutes

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...CORS_HEADERS,
    },
  });
}

async function fetchPackFromRegistry(
  registryUrl: string,
  packId: string,
): Promise<PackIndexEntry | null> {
  const resp = await fetch(registryUrl, { cf: { cacheTtl: 60 } });
  if (!resp.ok) {
    throw new Error(`Registry index fetch failed (${resp.status})`);
  }
  const index = (await resp.json()) as RegistryIndex;
  return index.packs.find((p) => p.id === packId) ?? null;
}

async function handleCreateCheckout(request: Request, env: Env): Promise<Response> {
  let body: CheckoutRequest;
  try {
    body = (await request.json()) as CheckoutRequest;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body' }, 400);
  }

  if (!body.pack_id || !body.success_url || !body.cancel_url) {
    return jsonResponse({ error: 'pack_id, success_url, and cancel_url are required' }, 400);
  }

  const pack = await fetchPackFromRegistry(env.REGISTRY_INDEX_URL, body.pack_id);
  if (!pack) {
    return jsonResponse({ error: `Pack not found: ${body.pack_id}` }, 404);
  }

  const priceCents = Math.round((pack.price_usd ?? 0) * 100);
  if (priceCents <= 0) {
    return jsonResponse({ error: 'Pack is free; no checkout required' }, 400);
  }

  const form = new URLSearchParams();
  form.set('mode', 'payment');
  form.set('success_url', body.success_url);
  form.set('cancel_url', body.cancel_url);
  form.set('line_items[0][price_data][currency]', 'usd');
  form.set('line_items[0][price_data][product_data][name]', pack.name);
  form.set('line_items[0][price_data][product_data][description]', pack.description);
  form.set('line_items[0][price_data][unit_amount]', String(priceCents));
  form.set('line_items[0][quantity]', '1');
  form.set('metadata[pack_id]', pack.id);
  form.set('metadata[pack_name]', pack.name);
  form.set('metadata[pack_version]', pack.version);
  if (body.customer_email) {
    form.set('customer_email', body.customer_email);
  }

  const stripeResp = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
  });

  if (!stripeResp.ok) {
    const errText = await stripeResp.text();
    return jsonResponse({ error: `Stripe API error: ${errText}` }, 502);
  }

  const session = (await stripeResp.json()) as { id: string; url: string | null };
  return jsonResponse({
    session_id: session.id,
    url: session.url ?? '',
  });
}

async function handleStripeWebhook(request: Request, env: Env): Promise<Response> {
  const sigHeader = request.headers.get('Stripe-Signature') ?? '';
  const rawBody = await request.text();

  const valid = await verifyStripeWebhookSignature(
    rawBody,
    sigHeader,
    env.STRIPE_WEBHOOK_SECRET,
  );
  if (!valid) {
    return jsonResponse({ error: 'Invalid Stripe webhook signature' }, 400);
  }

  const event = JSON.parse(rawBody) as {
    type: string;
    data?: {
      object?: {
        id?: string;
        payment_status?: string;
        customer_email?: string;
        customer_details?: { email?: string };
        amount_total?: number;
        metadata?: { pack_id?: string };
      };
    };
  };

  if (event.type === 'checkout.session.completed') {
    const session = event.data?.object;
    const sessionId = session?.id ?? '';
    const packId = session?.metadata?.pack_id ?? '';
    const paid = session?.payment_status === 'paid' || session?.payment_status === 'no_payment_required';

    if (sessionId && packId && paid) {
      const kvKey = `session:${sessionId}`;
      const existing = await env.LICENSES_KV.get(kvKey);
      if (!existing) {
        const record: FulfillmentRecord = {
          session_id: sessionId,
          pack_id: packId,
          customer_email:
            session?.customer_details?.email ?? session?.customer_email ?? '',
          amount_total_cents: session?.amount_total ?? 0,
          fulfilled_at: new Date().toISOString(),
        };
        await env.LICENSES_KV.put(kvKey, JSON.stringify(record));
      }
    }
  }

  return jsonResponse({ received: true });
}

async function handleFulfillDownload(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const sessionId = url.searchParams.get('session_id')?.trim() ?? '';
  const packId = url.searchParams.get('pack_id')?.trim() ?? '';

  if (!sessionId || !packId) {
    return jsonResponse({ error: 'session_id and pack_id query params are required' }, 400);
  }

  const rawRecord = await env.LICENSES_KV.get(`session:${sessionId}`);
  if (!rawRecord) {
    return jsonResponse({ error: 'Verified payment record not found for session' }, 403);
  }

  const record = JSON.parse(rawRecord) as FulfillmentRecord;
  if (record.pack_id !== packId) {
    return jsonResponse({ error: 'Session does not match requested pack_id' }, 403);
  }

  const objectKey = `packs/${packId}.promptpack`;
  const head = await env.PACKS_BUCKET.head(objectKey);
  if (!head) {
    return jsonResponse({ error: 'Paid pack archive missing from private R2 bucket' }, 404);
  }

  const { token, expiresAt } = await mintDownloadToken(
    sessionId,
    packId,
    env.DOWNLOAD_SIGNING_SECRET,
    PRESIGN_TTL_SECONDS,
  );

  // Mint a 15-minute pre-signed R2 URL when S3 API credentials are configured;
  // otherwise return a 15-minute signed Worker stream URL backed by private R2.
  let downloadUrl: string;
  if (env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY) {
    downloadUrl = await createR2PresignedGetUrl({
      accountId: env.R2_ACCOUNT_ID,
      bucket: env.R2_BUCKET_NAME,
      objectKey,
      accessKeyId: env.R2_ACCESS_KEY_ID,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      expiresSeconds: PRESIGN_TTL_SECONDS,
    });
  } else {
    downloadUrl = `${url.origin}/api/download/stream?pack_id=${encodeURIComponent(
      packId,
    )}&token=${encodeURIComponent(token)}`;
  }

  return jsonResponse({
    pack_id: packId,
    session_id: sessionId,
    download_token: token,
    download_url: downloadUrl,
    expires_in_seconds: PRESIGN_TTL_SECONDS,
    expires_at: new Date(expiresAt * 1000).toISOString(),
  });
}

async function handleStreamDownload(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const packId = url.searchParams.get('pack_id')?.trim() ?? '';
  const token = url.searchParams.get('token')?.trim() ?? '';

  if (!packId || !token) {
    return jsonResponse({ error: 'pack_id and token are required' }, 400);
  }

  const check = await verifyDownloadToken(token, packId, env.DOWNLOAD_SIGNING_SECRET);
  if (!check.valid) {
    return jsonResponse({ error: 'Invalid or expired download token' }, 403);
  }

  const obj = await env.PACKS_BUCKET.get(`packs/${packId}.promptpack`);
  if (!obj) {
    return jsonResponse({ error: 'Pack archive not found' }, 404);
  }

  return new Response(obj.body, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${packId}.promptpack"`,
      'Cache-Control': 'private, no-store',
      ...CORS_HEADERS,
    },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    if (request.method === 'GET' && url.pathname === '/api/health') {
      return jsonResponse({ ok: true, service: 'promptpack-fulfillment' });
    }
    if (request.method === 'POST' && url.pathname === '/api/checkout') {
      return handleCreateCheckout(request, env);
    }
    if (request.method === 'POST' && url.pathname === '/api/webhook/stripe') {
      return handleStripeWebhook(request, env);
    }
    if (request.method === 'GET' && url.pathname === '/api/fulfill') {
      return handleFulfillDownload(request, env);
    }
    if (request.method === 'GET' && url.pathname === '/api/download/stream') {
      return handleStreamDownload(request, env);
    }

    return jsonResponse({ error: 'Not found' }, 404);
  },
};
