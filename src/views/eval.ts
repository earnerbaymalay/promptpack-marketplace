import {
  downloadPackJson,
  executePackEval,
  getLocalLibraryRecords,
  loadEvalHistoryCombined,
  simulateBenchmarkEval,
} from '../ipc';
import {
  el,
  escapeHtml,
  renderHeaderTelemetry,
  showToast,
  state,
  switchTab,
} from '../state';
import type { EvalSummary, PromptPack } from '../types';
import { renderBenchmarkTable } from './catalog';

export function renderQuickEvalSnapshot(): void {
  const box = el('quick-eval-snapshot');
  const latest = state.activeEval || state.evalHistory[0] || null;
  if (!latest) {
    box.innerHTML = `
      <div style="padding:20px; text-align:center; color:var(--fg-muted); border:1px solid var(--void-border); background:var(--void-elevated);">
        No local evaluations recorded yet. Run your first Ollama eval to measure TTFT, TPOT, tok/s, and judge quality!
      </div>
    `;
    return;
  }

  const qualityPct = Math.round(latest.avg_quality * 100);
  const thresholdPct = Math.round(latest.threshold * 100);
  const meetsThreshold = latest.avg_quality >= latest.threshold;

  box.innerHTML = `
    <div style="border:1px solid var(--void-border); background:var(--void-elevated); padding:14px;">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
        <div>
          <strong style="font-family:var(--font-sans); font-size:14px;">${escapeHtml(latest.pack_name)}</strong>
          <span style="color:var(--fg-muted); font-size:11px; margin-left:6px;">on <code class="inline-code">${escapeHtml(latest.model)}</code></span>
        </div>
        <div style="display:flex; gap:6px; align-items:center;">
          ${latest.demo_mode ? `<span class="badge warn">Seed / Offline Sim</span>` : `<span class="badge verified">Live Ollama</span>`}
          <span class="badge ${meetsThreshold ? 'pass' : 'fail'}">${latest.passed}/${latest.total_cases} Passed</span>
        </div>
      </div>

      <div style="display:grid; grid-template-columns:repeat(4, 1fr); gap:8px; margin-bottom:10px;">
        <div style="background:var(--void); border:1px solid var(--void-border); padding:8px;">
          <div class="kpi-label">TTFT</div>
          <div style="font-weight:700; font-size:14px;">${latest.avg_ttft_ms.toFixed(1)} ms</div>
        </div>
        <div style="background:var(--void); border:1px solid var(--void-border); padding:8px;">
          <div class="kpi-label">TPOT</div>
          <div style="font-weight:700; font-size:14px;">${latest.avg_tpot_ms.toFixed(1)} ms</div>
        </div>
        <div style="background:var(--void); border:1px solid var(--void-border); padding:8px;">
          <div class="kpi-label">Throughput</div>
          <div style="font-weight:700; font-size:14px; color:var(--accent);">${latest.avg_tokens_per_sec.toFixed(1)} tok/s</div>
        </div>
        <div style="background:var(--void); border:1px solid var(--void-border); padding:8px;">
          <div class="kpi-label">Quality</div>
          <div style="font-weight:700; font-size:14px; color:${meetsThreshold ? 'var(--success)' : 'var(--error)'};">${latest.avg_quality.toFixed(2)} <span style="font-size:10px; color:var(--fg-subtle);">/ ${latest.threshold.toFixed(2)}</span></div>
        </div>
      </div>

      <div style="font-size:10px; color:var(--fg-muted); display:flex; justify-content:space-between;">
        <span>Judge Quality Score (${qualityPct}%) vs Threshold (${thresholdPct}%)</span>
        <span>Judge: ${escapeHtml(latest.judge_model)}</span>
      </div>
      <div class="meter-track">
        <div class="meter-fill ${meetsThreshold ? '' : 'fail'}" style="width:${Math.min(100, qualityPct)}%;"></div>
        <div class="threshold-tick" style="left:${Math.min(100, thresholdPct)}%;" title="Pass threshold: ${thresholdPct}%"></div>
      </div>
    </div>
  `;
}

export function populateEvalSelectors(): void {
  const select = el<HTMLSelectElement>('eval-pack-select');
  const prev = select.value;
  const optionsMap = new Map<string, { label: string; installed: boolean }>();

  for (const local of state.installedPacks) {
    optionsMap.set(local.id, {
      label: `★ ${local.name} (v${local.version} • Local Library)`,
      installed: true,
    });
  }
  for (const reg of state.registryPacks) {
    if (!optionsMap.has(reg.id)) {
      optionsMap.set(reg.id, {
        label: `${reg.name} (v${reg.version} • Registry)`,
        installed: false,
      });
    }
  }

  select.innerHTML = Array.from(optionsMap.entries())
    .map(([id, info]) => `<option value="${escapeHtml(id)}">${escapeHtml(info.label)}</option>`)
    .join('');

  if (prev && optionsMap.has(prev)) {
    select.value = prev;
  }
  updateEvalRunnerMeta();

  const histFilter = el<HTMLSelectElement>('eval-history-filter');
  const prevHist = histFilter.value;
  const seenPacks = new Map<string, string>();
  for (const h of state.evalHistory) {
    seenPacks.set(h.pack_id, h.pack_name);
  }
  histFilter.innerHTML =
    `<option value="">All Evaluated Packs (${state.evalHistory.length} runs)</option>` +
    Array.from(seenPacks.entries())
      .map(([id, name]) => `<option value="${escapeHtml(id)}">${escapeHtml(name)}</option>`)
      .join('');
  if (prevHist && seenPacks.has(prevHist)) {
    histFilter.value = prevHist;
  }
}

export function updateEvalRunnerMeta(): void {
  const packId = el<HTMLSelectElement>('eval-pack-select').value;
  const localRec = getLocalLibraryRecords()[packId];
  const badge = el('eval-pack-meta');
  if (localRec?.pack) {
    const e = localRec.pack.eval;
    badge.textContent = `${e.test_cases.length} cases • Judge: ${e.judge_model} • Threshold: ${e.threshold.toFixed(2)}`;
  } else {
    badge.textContent = `Judge: qwen2.5-coder:1.5b • Threshold: 0.70`;
  }
}

export function selectPackForEval(packId: string): void {
  el<HTMLSelectElement>('eval-pack-select').value = packId;
  updateEvalRunnerMeta();
  switchTab('eval');
}

function getSelectedEvalModel(): string {
  const sel = el<HTMLSelectElement>('eval-model-select').value;
  if (sel === '__custom__') {
    return el<HTMLInputElement>('eval-custom-model').value.trim() || state.config.default_model;
  }
  return sel;
}

export function renderEvalDashboard(): void {
  const kpiPanel = el('eval-kpi-panel');
  const casesList = el('eval-cases-list');
  const historyList = el('eval-history-list');
  const filterPackId = el<HTMLSelectElement>('eval-history-filter').value;

  const visibleHistory = filterPackId
    ? state.evalHistory.filter((h) => h.pack_id === filterPackId)
    : state.evalHistory;

  const active = state.activeEval || visibleHistory[0] || null;

  if (!active) {
    kpiPanel.innerHTML = `
      <div class="panel-card" style="grid-column:1/-1; text-align:center; color:var(--fg-muted);">
        Select a PromptPack above and click <strong>Run Ollama Eval</strong> (or <strong>Simulate Benchmark</strong>) to populate metrics.
      </div>
    `;
    casesList.innerHTML = `<div style="color:var(--fg-muted); padding:20px; text-align:center;">No test case results to display.</div>`;
  } else {
    const qualityPct = Math.min(100, Math.round(active.avg_quality * 100));
    const thresholdPct = Math.min(100, Math.round(active.threshold * 100));
    const qualityPass = active.avg_quality >= active.threshold;
    const passRatePct = active.total_cases > 0 ? Math.round((active.passed / active.total_cases) * 100) : 0;

    el('eval-active-title').textContent = `${active.pack_name} • ${active.model} (${active.demo_mode ? 'Simulated Benchmark' : 'Ollama Run'})`;

    kpiPanel.innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">Avg TTFT</div>
        <div class="kpi-value">${active.avg_ttft_ms.toFixed(1)} <span style="font-size:12px; font-weight:400;">ms</span></div>
        <div class="kpi-sub">Time to First Token</div>
        <div class="meter-track"><div class="meter-fill accent" style="width:${Math.min(100, Math.max(8, 100 - active.avg_ttft_ms / 10))}%;"></div></div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">Avg TPOT</div>
        <div class="kpi-value">${active.avg_tpot_ms.toFixed(2)} <span style="font-size:12px; font-weight:400;">ms</span></div>
        <div class="kpi-sub">Time per Output Token</div>
        <div class="meter-track"><div class="meter-fill accent" style="width:${Math.min(100, Math.max(8, 100 - active.avg_tpot_ms * 2))}%;"></div></div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">Throughput</div>
        <div class="kpi-value" style="color:var(--accent);">${active.avg_tokens_per_sec.toFixed(1)} <span style="font-size:12px; font-weight:400;">tok/s</span></div>
        <div class="kpi-sub">Local generation speed</div>
        <div class="meter-track"><div class="meter-fill accent" style="width:${Math.min(100, active.avg_tokens_per_sec)}%;"></div></div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">Quality vs Threshold</div>
        <div class="kpi-value" style="color:${qualityPass ? 'var(--success)' : 'var(--error)'};">${active.avg_quality.toFixed(2)} <span style="font-size:12px; color:var(--fg-muted);">/ ${active.threshold.toFixed(2)}</span></div>
        <div class="kpi-sub">Judge: ${escapeHtml(active.judge_model)}</div>
        <div class="meter-track">
          <div class="meter-fill ${qualityPass ? '' : 'fail'}" style="width:${qualityPct}%;"></div>
          <div class="threshold-tick" style="left:${thresholdPct}%;" title="Threshold ${active.threshold.toFixed(2)}"></div>
        </div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">Case Pass Rate</div>
        <div class="kpi-value"><span style="color:var(--success);">${active.passed}</span> / ${active.total_cases}</div>
        <div class="kpi-sub">${active.failed} failed (${passRatePct}% pass)</div>
        <div class="meter-track"><div class="meter-fill ${active.failed === 0 ? '' : 'fail'}" style="width:${passRatePct}%;"></div></div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">Tokens In / Out</div>
        <div class="kpi-value" style="font-size:17px;">${active.total_tokens_in} → ${active.total_tokens_out}</div>
        <div class="kpi-sub">Local cost: $0.00</div>
      </div>
    `;

    casesList.innerHTML = active.details
      .map((d) => {
        const qVal = d.quality_score ?? 0;
        const qPct = Math.min(100, Math.round(qVal * 100));
        const tPct = Math.min(100, Math.round(active.threshold * 100));
        return `
          <div class="case-card ${d.passed ? 'pass' : 'fail'}">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
              <div>
                <strong style="font-family:var(--font-sans); font-size:14px;">${escapeHtml(d.test_case)}</strong>
                <span class="badge ${d.passed ? 'pass' : 'fail'}" style="margin-left:8px;">${d.passed ? 'PASS' : 'FAIL'}</span>
              </div>
              <div style="font-family:var(--font-sans); font-weight:700; font-size:15px; color:${d.passed ? 'var(--success)' : 'var(--error)'};">
                Score: ${d.quality_score !== null ? d.quality_score.toFixed(2) : 'N/A'} <span style="font-size:11px; color:var(--fg-subtle); font-weight:400;">(threshold ${active.threshold.toFixed(2)})</span>
              </div>
            </div>

            <div class="meter-track" style="margin:8px 0;">
              <div class="meter-fill ${d.passed ? '' : 'fail'}" style="width:${qPct}%;"></div>
              <div class="threshold-tick" style="left:${tPct}%;"></div>
            </div>

            <div style="font-size:11px; color:var(--fg-muted); margin-bottom:6px;">
              <strong>Judge Verdict:</strong> ${escapeHtml(d.judge_reason || 'No reason provided')}
            </div>

            <div class="case-metrics-row">
              <div><span style="color:var(--fg-subtle);">TTFT:</span> <strong>${d.ttft_ms.toFixed(1)} ms</strong></div>
              <div><span style="color:var(--fg-subtle);">TPOT:</span> <strong>${d.tpot_ms.toFixed(2)} ms</strong></div>
              <div><span style="color:var(--fg-subtle);">Speed:</span> <strong>${d.tokens_per_sec.toFixed(1)} tok/s</strong></div>
              <div><span style="color:var(--fg-subtle);">Tokens:</span> <strong>${d.tokens_in} in / ${d.tokens_out} out</strong> (${d.total_ms.toFixed(0)} ms)</div>
            </div>

            <details style="margin-top:8px;">
              <summary style="cursor:pointer; font-size:11px; color:var(--accent);">View Case Inputs &amp; Model Output</summary>
              <div style="margin-top:8px; display:grid; gap:8px;">
                <div>
                  <div class="form-label">Inputs</div>
                  <pre class="code-block">${escapeHtml(JSON.stringify(d.input, null, 2))}</pre>
                </div>
                <div>
                  <div class="form-label">Model Response</div>
                  <pre class="code-block">${escapeHtml(d.output)}</pre>
                </div>
              </div>
            </details>
          </div>
        `;
      })
      .join('');
  }

  if (visibleHistory.length === 0) {
    historyList.innerHTML = `<div style="color:var(--fg-muted); padding:20px; text-align:center;">No eval history runs yet.</div>`;
  } else {
    historyList.innerHTML = visibleHistory
      .map((item, idx) => {
        const isSelected =
          active &&
          item.pack_id === active.pack_id &&
          item.evaluated_at === active.evaluated_at &&
          item.model === active.model;
        const passAll = item.failed === 0 && item.total_cases > 0;
        const ts = item.evaluated_at.replace('T', ' ').slice(0, 19);
        return `
          <div class="history-item ${isSelected ? 'selected' : ''}" data-hist-idx="${idx}">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
              <strong style="font-size:12px;">${escapeHtml(item.pack_name)}</strong>
              <span class="badge ${passAll ? 'pass' : 'fail'}">${item.passed}/${item.total_cases} pass</span>
            </div>
            <div style="font-size:11px; color:var(--fg-muted); margin-top:4px;">
              Model: <code class="inline-code">${escapeHtml(item.model)}</code> • Quality: <strong>${item.avg_quality.toFixed(2)}</strong>
            </div>
            <div style="font-size:10px; color:var(--fg-subtle); margin-top:4px; display:flex; justify-content:space-between;">
              <span>TTFT ${item.avg_ttft_ms.toFixed(0)}ms • TPOT ${item.avg_tpot_ms.toFixed(1)}ms • ${item.avg_tokens_per_sec.toFixed(1)} tok/s</span>
              <span>${escapeHtml(ts)}</span>
            </div>
          </div>
        `;
      })
      .join('');

    historyList.querySelectorAll<HTMLElement>('.history-item').forEach((node) => {
      node.addEventListener('click', () => {
        const idx = Number(node.dataset.histIdx ?? 0);
        if (visibleHistory[idx]) {
          state.activeEval = visibleHistory[idx];
          renderEvalDashboard();
          renderQuickEvalSnapshot();
        }
      });
    });
  }
}

export async function runEvalFlow(simulateOnly: boolean): Promise<void> {
  const packId = el<HTMLSelectElement>('eval-pack-select').value;
  const model = getSelectedEvalModel();
  if (!packId) {
    showToast('Select a PromptPack first.', 'error');
    return;
  }

  const runBtn = el<HTMLButtonElement>('run-eval-btn');
  const simBtn = el<HTMLButtonElement>('simulate-eval-btn');
  const statusEl = el('eval-runner-status');

  runBtn.disabled = true;
  simBtn.disabled = true;
  statusEl.textContent = simulateOnly
    ? `Running deterministic benchmark simulation on ${model}…`
    : `Verifying Ed25519 signature & running eval cases on Ollama (${model})…`;

  try {
    const entry = state.registryPacks.find((p) => p.id === packId);
    const packJson = await downloadPackJson(packId, entry);
    const parsed = JSON.parse(packJson) as PromptPack;

    let summary: EvalSummary;
    if (simulateOnly) {
      summary = simulateBenchmarkEval(parsed, model);
    } else {
      summary = await executePackEval(packJson, model);
    }

    state.activeEval = summary;
    state.evalHistory = await loadEvalHistoryCombined();
    populateEvalSelectors();
    renderEvalDashboard();
    renderQuickEvalSnapshot();
    renderBenchmarkTable();
    renderHeaderTelemetry();
    statusEl.textContent = `Completed ${summary.total_cases} case(s) on ${summary.model}: ${summary.passed}/${summary.total_cases} passed • Avg Quality ${summary.avg_quality.toFixed(2)} • ${summary.avg_tokens_per_sec.toFixed(1)} tok/s.`;
    showToast(`Evaluation finished: ${summary.passed}/${summary.total_cases} passed`, 'success');
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    statusEl.innerHTML = `<span style="color:var(--warning);">${escapeHtml(msg)}</span>`;
    showToast(msg, 'error');
  } finally {
    runBtn.disabled = false;
    simBtn.disabled = false;
  }
}

export function wireEvalEvents(): void {
  el<HTMLSelectElement>('eval-pack-select').addEventListener('change', updateEvalRunnerMeta);
  el<HTMLSelectElement>('eval-model-select').addEventListener('change', (e) => {
    const isCustom = (e.target as HTMLSelectElement).value === '__custom__';
    el('eval-custom-model-wrap').style.display = isCustom ? 'block' : 'none';
  });
  el<HTMLSelectElement>('eval-history-filter').addEventListener('change', () => {
    state.activeEval = null;
    renderEvalDashboard();
  });
  el('refresh-history-btn').addEventListener('click', async () => {
    state.evalHistory = await loadEvalHistoryCombined();
    populateEvalSelectors();
    renderEvalDashboard();
    showToast('Reloaded evaluation history.', 'info');
  });
  el('run-eval-btn').addEventListener('click', () => void runEvalFlow(false));
  el('simulate-eval-btn').addEventListener('click', () => void runEvalFlow(true));
}
