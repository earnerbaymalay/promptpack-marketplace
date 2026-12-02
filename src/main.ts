import {
  fetchRegistryIndex,
  getAppConfig,
  getInstalledPacksCombined,
  loadEvalHistoryCombined,
} from './ipc';
import { SEED_CODE_REVIEW_PACK_JSON } from './seedData';
import { el, renderHeaderTelemetry, state, switchTab } from './state';
import {
  handleDroppedOrPickedText,
  populateTagDropdown,
  renderLibraryGrid,
  renderMarketplaceGrid,
  setCatalogCallbacks,
  wireCatalogEvents,
} from './views/catalog';
import {
  type CheckoutCallbacks,
  handleStripeReturnQueryParams,
  openCheckoutModal,
} from './views/checkout';
import {
  populateEvalSelectors,
  renderEvalDashboard,
  renderQuickEvalSnapshot,
  selectPackForEval,
  wireEvalEvents,
} from './views/eval';
import { syncSettingsInputs, wireSettingsEvents } from './views/settings';

async function refreshLibraryAndSelectors(): Promise<void> {
  state.installedPacks = await getInstalledPacksCombined();
  populateEvalSelectors();
  renderLibraryGrid();
  renderMarketplaceGrid();
  renderHeaderTelemetry();
}

const checkoutCallbacks: CheckoutCallbacks = {
  onConfigChanged: syncSettingsInputs,
  onLibraryChanged: refreshLibraryAndSelectors,
};

function wireNavigationAndModals(): void {
  document.querySelectorAll<HTMLButtonElement>('.nav-tabs button').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.tab) switchTab(btn.dataset.tab);
    });
  });

  el('jump-eval-btn').addEventListener('click', () => switchTab('eval'));

  el('close-inspector-btn').addEventListener('click', () =>
    el('inspector-modal').classList.remove('open'),
  );
  el('close-checkout-btn').addEventListener('click', () =>
    el('checkout-modal').classList.remove('open'),
  );
  ['inspector-modal', 'checkout-modal'].forEach((modalId) => {
    const backdrop = el(modalId);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.classList.remove('open');
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      el('inspector-modal').classList.remove('open');
      el('checkout-modal').classList.remove('open');
    }
  });
}

async function bootstrap(): Promise<void> {
  setCatalogCallbacks({
    onOpenCheckout: (entry) => openCheckoutModal(entry, checkoutCallbacks),
    onSelectPackForEval: selectPackForEval,
    onLibraryChanged: refreshLibraryAndSelectors,
    onRegistryChanged: populateEvalSelectors,
  });

  wireNavigationAndModals();
  wireCatalogEvents();
  wireEvalEvents();
  wireSettingsEvents({ onLibraryChanged: refreshLibraryAndSelectors });

  state.config = await getAppConfig();
  syncSettingsInputs();

  const [index, installed, history] = await Promise.all([
    fetchRegistryIndex(),
    getInstalledPacksCombined(),
    loadEvalHistoryCombined(),
  ]);

  state.registryPacks = index.packs || [];
  state.installedPacks = installed;
  state.evalHistory = history;
  state.activeEval = history[0] || null;

  // Pre-verify the signed seed pack into the Dropzone summary on startup
  await handleDroppedOrPickedText(
    SEED_CODE_REVIEW_PACK_JSON,
    'code-review-expert.promptpack',
    true,
  );

  populateTagDropdown();
  populateEvalSelectors();
  renderHeaderTelemetry();
  renderMarketplaceGrid();
  renderQuickEvalSnapshot();
  renderEvalDashboard();
  renderLibraryGrid();
  handleStripeReturnQueryParams(checkoutCallbacks);
}

void bootstrap();
