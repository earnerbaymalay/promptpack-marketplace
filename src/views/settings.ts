import { generateRandomHex } from '../crypto';
import {
  createSignedPack,
  getAppConfig,
  savePackToLocalLibrary,
  submitPackToRegistry,
  updateAppConfigKey,
  verifyAndInspectPack,
  watchPacksDir,
} from '../ipc';
import {
  el,
  escapeHtml,
  renderHeaderTelemetry,
  showToast,
  state,
  triggerJsonDownload,
} from '../state';
import type { VariableSpec } from '../types';

export interface SettingsCallbacks {
  onLibraryChanged: () => Promise<void>;
}

export function syncSettingsInputs(): void {
  el<HTMLInputElement>('setting-ollama-url').value = state.config.ollama_url;
  el<HTMLInputElement>('setting-default-model').value = state.config.default_model;
  el<HTMLInputElement>('setting-registry-url').value = state.config.registry_url;
  el<HTMLInputElement>('setting-stripe-pk').value = state.config.stripe_publishable_key || '';
  el<HTMLInputElement>('setting-fulfillment-url').value = state.config.fulfillment_api_url || '';
}

export function wireSettingsEvents(callbacks: SettingsCallbacks): void {
  // Create & Sign Pack
  el('gen-privkey-btn').addEventListener('click', () => {
    const inp = el<HTMLInputElement>('create-privkey');
    inp.type = 'text';
    inp.value = generateRandomHex(32);
    showToast('Generated fresh 32-byte Ed25519 private seed locally.', 'info');
  });

  el('create-pack-btn').addEventListener('click', async () => {
    const name = el<HTMLInputElement>('create-name').value.trim();
    const version = el<HTMLInputElement>('create-version').value.trim() || '1.0.0';
    const author = el<HTMLInputElement>('create-author').value.trim() || 'creator';
    const tagsRaw = el<HTMLInputElement>('create-tags').value;
    const description = el<HTMLInputElement>('create-desc').value.trim();
    const system = el<HTMLTextAreaElement>('create-system').value.trim();
    const userTemplate = el<HTMLTextAreaElement>('create-template').value.trim();
    const caseName = el<HTMLInputElement>('create-case-name').value.trim() || 'smoke-case-1';
    const criteriaRaw = el<HTMLInputElement>('create-case-criteria').value;
    const judgeModel = el<HTMLInputElement>('create-judge').value.trim() || 'qwen2.5-coder:1.5b';
    const threshold = Number(el<HTMLInputElement>('create-threshold').value) || 0.75;
    const privateKeyHex = el<HTMLInputElement>('create-privkey').value.trim();

    if (!name || !system || !userTemplate || !privateKeyHex) {
      showToast('Fill Pack Name, System Prompt, User Template, and 64-hex Private Seed.', 'error');
      return;
    }

    const variables: Record<string, VariableSpec> = {};
    const sampleInput: Record<string, string> = {};
    const matches = userTemplate.matchAll(/\{([a-zA-Z0-9_]+)\}/g);
    for (const m of matches) {
      const varName = m[1];
      if (varName && !variables[varName]) {
        variables[varName] = {
          type: 'string',
          description: `Input parameter for ${varName}`,
          required: true,
          default: null,
          enum_values: null,
        };
        sampleInput[varName] = `sample_${varName}`;
      }
    }

    const now = new Date().toISOString();
    try {
      const signedJson = await createSignedPack(
        {
          id: '',
          name,
          version,
          author,
          author_pubkey: '',
          description: description || `${name} prompt pack`,
          tags: tagsRaw
            .split(',')
            .map((t) => t.trim().toLowerCase())
            .filter(Boolean),
          created_at: now,
          updated_at: now,
          license: 'MIT',
          homepage: null,
          repository: null,
        },
        {
          system,
          user_template: userTemplate,
          few_shot: [],
          variables,
        },
        {
          test_cases: [
            {
              name: caseName,
              input: sampleInput,
              expected_output: null,
              criteria: criteriaRaw
                .split(',')
                .map((c) => c.trim())
                .filter(Boolean),
            },
          ],
          metrics: [{ name: 'quality', weight: 1.0, threshold }],
          judge_model: judgeModel,
          threshold,
        },
        privateKeyHex,
      );

      state.lastCreatedPackJson = signedJson;
      const report = await verifyAndInspectPack(
        signedJson,
        `${name.toLowerCase().replace(/\s+/g, '-')}.promptpack`,
      );
      if (report.pack) {
        savePackToLocalLibrary(report.pack, signedJson, report.verified);
      }
      await callbacks.onLibraryChanged();
      el<HTMLButtonElement>('submit-registry-btn').disabled = false;

      const out = el('created-pack-output');
      out.innerHTML = `
        <div class="inspector-banner verified">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <strong>Signed Pack Created &amp; Verified (${escapeHtml(report.pack?.metadata.id || '')})</strong>
            <button type="button" class="btn lime" id="download-created-pack-btn">Download .promptpack</button>
          </div>
          <pre class="code-block" style="margin-top:8px;">${escapeHtml(signedJson)}</pre>
        </div>
      `;
      document.getElementById('download-created-pack-btn')?.addEventListener('click', () => {
        const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
        triggerJsonDownload(`${slug}.promptpack`, signedJson);
      });
      showToast(`Created, Ed25519-signed & imported "${name}"!`, 'success');
    } catch (err) {
      showToast(`Signing failed: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  });

  el('submit-registry-btn').addEventListener('click', async () => {
    if (!state.lastCreatedPackJson) return;
    const priceVal = Number(el<HTMLInputElement>('create-price').value) || 0;
    try {
      const res = await submitPackToRegistry({
        pack_json: state.lastCreatedPackJson,
        price_usd: priceVal > 0 ? priceVal : null,
        creator_wallet: null,
      });
      showToast(res, 'success');
    } catch (err) {
      showToast(
        `Registry submit failed: ${err instanceof Error ? err.message : String(err)}`,
        'error',
      );
    }
  });

  // Settings Handlers
  el('save-ollama-btn').addEventListener('click', async () => {
    try {
      const url = el<HTMLInputElement>('setting-ollama-url').value.trim();
      const model = el<HTMLInputElement>('setting-default-model').value.trim();
      if (url) await updateAppConfigKey('ollama_url', url);
      if (model) await updateAppConfigKey('default_model', model);
      state.config = await getAppConfig();
      renderHeaderTelemetry();
      showToast('Saved Ollama inference configuration.', 'success');
    } catch (err) {
      showToast(`Failed to save settings: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  });

  el('save-registry-btn').addEventListener('click', async () => {
    try {
      const regUrl = el<HTMLInputElement>('setting-registry-url').value.trim();
      if (regUrl) await updateAppConfigKey('registry_url', regUrl);
      state.config = await getAppConfig();
      showToast('Saved Registry index URL.', 'success');
    } catch (err) {
      showToast(
        `Failed to save registry URL: ${err instanceof Error ? err.message : String(err)}`,
        'error',
      );
    }
  });

  el('watch-dir-btn').addEventListener('click', async () => {
    try {
      const dir = el<HTMLInputElement>('setting-watch-dir').value.trim();
      await watchPacksDir(dir);
      showToast(`Watching "${dir}" for .promptpack changes.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), 'error');
    }
  });

  el('save-stripe-btn').addEventListener('click', async () => {
    try {
      const pk = el<HTMLInputElement>('setting-stripe-pk').value.trim();
      const url = el<HTMLInputElement>('setting-fulfillment-url').value.trim();
      await updateAppConfigKey('stripe_publishable_key', pk);
      await updateAppConfigKey('fulfillment_api_url', url);
      state.config = await getAppConfig();
      renderHeaderTelemetry();
      showToast('Saved Stripe Fulfillment configuration.', 'success');
    } catch (err) {
      showToast(
        `Failed to save fulfillment settings: ${err instanceof Error ? err.message : String(err)}`,
        'error',
      );
    }
  });
}
