import { getSavedLicenses, isTauriRuntime } from './ipc';
import type {
  AppConfig,
  EvalSummary,
  PackIndexEntry,
  PackInfo,
  VerificationReport,
} from './types';

export interface AppState {
  config: AppConfig;
  registryPacks: PackIndexEntry[];
  installedPacks: PackInfo[];
  evalHistory: EvalSummary[];
  activeEval: EvalSummary | null;
  lastVerification: VerificationReport | null;
  lastCreatedPackJson: string | null;
  filterMode: 'all' | 'free' | 'paid' | 'installed';
  searchQuery: string;
  selectedTag: string;
  activeCheckoutPack: PackIndexEntry | null;
}

export const state: AppState = {
  config: {
    ollama_url: 'http://localhost:11434',
    default_model: 'qwen2.5-coder:1.5b',
    temperature: 0.1,
    stripe_publishable_key: null,
    fulfillment_api_url: null,
    registry_url: 'https://earnerbaymalay.github.io/promptpack-index/index.json',
  },
  registryPacks: [],
  installedPacks: [],
  evalHistory: [],
  activeEval: null,
  lastVerification: null,
  lastCreatedPackJson: null,
  filterMode: 'all',
  searchQuery: '',
  selectedTag: '',
  activeCheckoutPack: null,
};

export function el<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing DOM element #${id}`);
  return node as T;
}

export function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

export function showToast(
  message: string,
  kind: 'info' | 'success' | 'error' = 'info',
): void {
  const stack = el('toast-stack');
  const item = document.createElement('div');
  item.className = `toast ${kind}`;
  item.textContent = message;
  stack.appendChild(item);
  window.setTimeout(() => {
    item.remove();
  }, 4200);
}

export function triggerJsonDownload(fileName: string, jsonContent: string): void {
  const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function switchTab(tabName: string): void {
  document.querySelectorAll<HTMLButtonElement>('.nav-tabs button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });
  document.querySelectorAll<HTMLElement>('.tab-panel').forEach((panel) => {
    panel.classList.toggle('active', panel.id === `tab-${tabName}`);
  });
}

export function hasStripeConfigured(): boolean {
  return Boolean(
    state.config.fulfillment_api_url && state.config.fulfillment_api_url.trim().length > 0,
  );
}

export function isPackInstalled(packId: string): boolean {
  return state.installedPacks.some((p) => p.id === packId);
}

export function isPackLicensed(packId: string): boolean {
  const licenses = getSavedLicenses();
  return Boolean(licenses[packId]);
}

export function renderHeaderTelemetry(): void {
  const tauri = isTauriRuntime();
  el('runtime-badge').innerHTML = tauri
    ? `<span class="status-dot ok"></span><span>Tauri IPC Connected</span>`
    : `<span class="status-dot lime"></span><span>WebCrypto Standalone Mode</span>`;

  const host = state.config.ollama_url.replace(/^https?:\/\//, '');
  el('ollama-badge').innerHTML = `<span class="status-dot ok"></span><span>Ollama: ${escapeHtml(host)} • ${escapeHtml(state.config.default_model)}</span>`;

  const stripeReady = hasStripeConfigured();
  el('stripe-badge').innerHTML = stripeReady
    ? `<span class="status-dot ok"></span><span>Stripe: Fulfillment Worker Ready</span>`
    : `<span class="status-dot warn"></span><span>Stripe: Demo / Offline Mode</span>`;

  const stripeStatusBadge = el('stripe-config-status');
  stripeStatusBadge.className = stripeReady ? 'badge pass' : 'badge warn';
  stripeStatusBadge.textContent = stripeReady
    ? 'Fulfillment Worker Active'
    : 'Worker Unset • Demo Fallback Active';

  el('nav-library-count').textContent = String(state.installedPacks.length);
  el('nav-eval-count').textContent = String(state.evalHistory.length);

  const nativeBtn = el('native-dialog-btn');
  nativeBtn.style.display = tauri ? 'inline-flex' : 'none';
}
