import {
  completeOfflineDemoCheckout,
  createStripeCheckoutSession,
  downloadPackJson,
  downloadPaidPackSecure,
  getAppConfig,
  getSavedLicenses,
  openExternalCheckoutUrl,
  savePackToLocalLibrary,
  updateAppConfigKey,
  verifyAndInspectPack,
  verifyPaidDownloadToken,
} from '../ipc';
import {
  el,
  escapeHtml,
  hasStripeConfigured,
  renderHeaderTelemetry,
  showToast,
  state,
} from '../state';
import type { PackIndexEntry } from '../types';

export interface CheckoutCallbacks {
  onConfigChanged: () => void;
  onLibraryChanged: () => Promise<void>;
}

export function openCheckoutModal(
  entry: PackIndexEntry,
  callbacks: CheckoutCallbacks,
): void {
  state.activeCheckoutPack = entry;
  const modal = el('checkout-modal');
  const price = (entry.price_usd ?? 0).toFixed(2);
  const stripeReady = hasStripeConfigured();
  const existingReceipt = getSavedLicenses()[entry.id];

  el('checkout-modal-title').textContent = `Checkout — ${entry.name}`;
  el('checkout-modal-sub').textContent = `Pack ID: ${entry.id} • Author: @${entry.author} • One-time license: $${price} USD`;

  const body = el('checkout-modal-body');
  body.innerHTML = `
    <div class="panel-card" style="background:var(--void-elevated); margin-bottom:14px; padding:14px;">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
        <div>
          <strong style="font-family:var(--font-sans); font-size:15px;">${escapeHtml(entry.name)} (v${escapeHtml(entry.version)})</strong>
          <div style="font-size:11px; color:var(--fg-muted); margin-top:2px;">${escapeHtml(entry.description)}</div>
        </div>
        <span class="price-tag paid" style="font-size:20px;">$${price}</span>
      </div>
    </div>

    <!-- Fulfillment Worker Status & Inline Quick Config -->
    <div class="inspector-banner ${stripeReady ? 'verified' : ''}" style="margin-top:0; margin-bottom:14px;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
        <strong>Stripe Fulfillment Worker Status</strong>
        ${
          stripeReady
            ? `<span class="badge pass">✓ Fulfillment Worker Active</span>`
            : `<span class="badge warn">Worker URL Not Set • Offline Demo Ready</span>`
        }
      </div>
      <p style="font-size:11px; color:var(--fg-muted); margin-top:6px;">
        ${
          stripeReady
            ? `Connected to server-side Fulfillment Worker (${escapeHtml(state.config.fulfillment_api_url || '')}). Stripe secret keys remain strictly server-side.`
            : `No Fulfillment Worker URL configured. Configure your Cloudflare Fulfillment Worker URL below for live Stripe Checkout, or use the Offline / Demo Sandbox Checkout locally.`
        }
      </p>
      <details style="margin-top:8px;">
        <summary style="cursor:pointer; font-size:11px; color:var(--accent);">Configure Fulfillment Endpoint Inline</summary>
        <div class="form-grid-2" style="margin-top:10px;">
          <div class="form-group" style="margin-bottom:6px;">
            <label class="form-label">Fulfillment Worker URL</label>
            <input type="url" id="modal-fulfillment-url" class="form-input" value="${escapeHtml(state.config.fulfillment_api_url || '')}" placeholder="https://fulfillment.palexus.dev">
          </div>
          <div class="form-group" style="margin-bottom:6px;">
            <label class="form-label">Publishable Key (pk_live_... / pk_test_...)</label>
            <input type="text" id="modal-stripe-pk" class="form-input" value="${escapeHtml(state.config.stripe_publishable_key || '')}" placeholder="pk_test_...">
          </div>
        </div>
        <button type="button" class="btn" id="modal-save-stripe-btn" style="margin-top:6px;">Save Endpoint to AppConfig</button>
      </details>
    </div>

    <!-- Step 1: Create Checkout Session -->
    <div style="margin-bottom:16px;">
      <div class="form-group">
        <label class="form-label" for="checkout-email">Customer Receipt Email (optional)</label>
        <input type="email" id="checkout-email" class="form-input" placeholder="developer@example.com">
      </div>
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        <button type="button" class="btn stripe" id="start-stripe-checkout-btn">
          Create Stripe Checkout Session ($${price})
        </button>
        <button type="button" class="btn lime" id="demo-checkout-btn">
          Complete Offline Demo Checkout (Sandbox Receipt)
        </button>
      </div>
      <div id="checkout-session-output" style="margin-top:10px; font-size:11px;"></div>
    </div>

    <!-- Step 2: License / Download Token Verification -->
    <div style="border-top:1px solid var(--void-border); padding-top:14px;">
      <div class="form-label">Verify Receipt / Download Token (<code class="inline-code">verify_download_token</code> + <code class="inline-code">download_pack_secure</code>)</div>
      <div style="display:flex; gap:8px;">
        <input
          type="text"
          id="checkout-token-input"
          class="form-input"
          placeholder="cs_test_...:hmac_sha256_hex"
          value="${escapeHtml(existingReceipt?.download_token || '')}"
        >
        <button type="button" class="btn primary" id="verify-token-btn">Verify &amp; Unlock Pack</button>
      </div>
      <div id="token-verify-output" style="margin-top:8px; font-size:11px; color:var(--fg-muted);"></div>
    </div>
  `;

  document.getElementById('modal-save-stripe-btn')?.addEventListener('click', async () => {
    const pk = (document.getElementById('modal-stripe-pk') as HTMLInputElement).value.trim();
    const url = (document.getElementById('modal-fulfillment-url') as HTMLInputElement).value.trim();
    try {
      await updateAppConfigKey('stripe_publishable_key', pk);
      await updateAppConfigKey('fulfillment_api_url', url);
      state.config = await getAppConfig();
      callbacks.onConfigChanged();
      renderHeaderTelemetry();
      openCheckoutModal(entry, callbacks);
      showToast('Fulfillment settings updated in AppConfig.', 'success');
    } catch (err) {
      showToast(
        `Failed to save fulfillment settings: ${err instanceof Error ? err.message : String(err)}`,
        'error',
      );
    }
  });

  document.getElementById('start-stripe-checkout-btn')?.addEventListener('click', async () => {
    const emailInput = (document.getElementById('checkout-email') as HTMLInputElement).value.trim();
    const out = el('checkout-session-output');
    out.innerHTML = `<span style="color:var(--fg-muted);">Creating Stripe Checkout session via Fulfillment Worker…</span>`;
    try {
      const originBase = window.location.origin + window.location.pathname;
      const session = await createStripeCheckoutSession({
        pack_id: entry.id,
        success_url: `${originBase}?success=true&pack=${encodeURIComponent(entry.id)}&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${originBase}?canceled=true&pack=${encodeURIComponent(entry.id)}`,
        customer_email: emailInput || null,
      });
      out.innerHTML = `
        <div class="inspector-banner verified" style="margin-top:6px;">
          <div><strong>Session Created:</strong> <code class="inline-code">${escapeHtml(session.session_id)}</code></div>
          <div style="margin-top:6px; display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
            <button type="button" class="btn stripe" id="open-stripe-url-btn">Open Stripe Checkout Page ↗</button>
            <span style="color:var(--fg-muted);">Complete payment in browser, then paste your download token below.</span>
          </div>
        </div>
      `;
      document.getElementById('open-stripe-url-btn')?.addEventListener('click', () => {
        if (session.url) void openExternalCheckoutUrl(session.url);
      });
      if (session.url) {
        await openExternalCheckoutUrl(session.url);
      }
    } catch (err) {
      out.innerHTML = `<div style="color:var(--warning); margin-top:4px;">${escapeHtml(err instanceof Error ? err.message : String(err))}</div>`;
    }
  });

  document.getElementById('demo-checkout-btn')?.addEventListener('click', async () => {
    const emailInput = (document.getElementById('checkout-email') as HTMLInputElement).value.trim();
    try {
      const receipt = await completeOfflineDemoCheckout(entry, emailInput);
      const tokenInput = document.getElementById('checkout-token-input') as HTMLInputElement | null;
      if (tokenInput) tokenInput.value = receipt.download_token;

      const rawJson = await downloadPackJson(entry.id, entry);
      const report = await verifyAndInspectPack(rawJson, `${entry.id}.promptpack`);
      if (report.pack) {
        savePackToLocalLibrary(report.pack, rawJson, report.verified);
      }
      await callbacks.onLibraryChanged();

      const out = el('checkout-session-output');
      out.innerHTML = `
        <div class="inspector-banner verified" style="margin-top:6px;">
          <div><span class="badge pass">Sandbox Receipt Issued</span> Session <code class="inline-code">${escapeHtml(receipt.session_id)}</code></div>
          <div style="margin-top:4px; color:var(--fg-muted);">HMAC Token generated &amp; "${escapeHtml(entry.name)}" unlocked in Local Library.</div>
        </div>
      `;
      showToast(`Sandbox checkout complete — "${entry.name}" unlocked & installed!`, 'success');
    } catch (err) {
      showToast(`Demo checkout error: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  });

  document.getElementById('verify-token-btn')?.addEventListener('click', async () => {
    const token = (document.getElementById('checkout-token-input') as HTMLInputElement).value.trim();
    const out = el('token-verify-output');
    if (!token) {
      out.innerHTML = `<span style="color:var(--error);">Enter a session_id:hmac download token first.</span>`;
      return;
    }
    try {
      const valid = await verifyPaidDownloadToken(token, entry.id);
      if (!valid) {
        out.innerHTML = `<span style="color:var(--error);">✕ Invalid HMAC download token for pack ${escapeHtml(entry.id)}.</span>`;
        return;
      }
      const rawJson = await downloadPaidPackSecure(entry.id, token, entry);
      const report = await verifyAndInspectPack(rawJson, `${entry.id}.promptpack`);
      if (report.pack) {
        savePackToLocalLibrary(report.pack, rawJson, report.verified);
      }
      await callbacks.onLibraryChanged();
      out.innerHTML = `<span style="color:var(--success);">✓ Token verified! Pack securely downloaded, Ed25519-checked, and added to Local Library.</span>`;
      showToast(`Verified token & installed "${entry.name}"`, 'success');
    } catch (err) {
      out.innerHTML = `<span style="color:var(--error);">Verification failed: ${escapeHtml(err instanceof Error ? err.message : String(err))}</span>`;
    }
  });

  modal.classList.add('open');
}

export function handleStripeReturnQueryParams(callbacks: CheckoutCallbacks): void {
  const params = new URLSearchParams(window.location.search);
  const packId = params.get('pack');
  if (params.get('success') === 'true' && packId) {
    const entry = state.registryPacks.find((p) => p.id === packId);
    if (entry) {
      openCheckoutModal(entry, callbacks);
      showToast(
        `Returned from Stripe Checkout for "${entry.name}". Verify your receipt token or unlock below.`,
        'success',
      );
    }
    window.history.replaceState({}, '', window.location.pathname);
  } else if (params.get('canceled') === 'true' && packId) {
    showToast('Stripe Checkout canceled.', 'info');
    window.history.replaceState({}, '', window.location.pathname);
  }
}
