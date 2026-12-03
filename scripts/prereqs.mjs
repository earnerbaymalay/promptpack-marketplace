#!/usr/bin/env node
// Guided prerequisite check/installer. Zero dependencies. Works on Windows, macOS, Linux.
//   node scripts/prereqs.mjs            interactive: offers to install anything missing
//   node scripts/prereqs.mjs --check    report only (CI / pre-build), exit 1 if a required tool is missing
//   node scripts/prereqs.mjs --yes      accept the suggested install command for everything missing
// EDIT the TOOLS list for your repo. Every install command is shown and confirmed before it runs.
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';

const TOOLS = [
  { name: 'Node.js', cmd: 'node --version', min: '20', required: true, why: 'frontend build (Vite)',
    install: { win32: 'winget install -e --id OpenJS.NodeJS.LTS', darwin: 'brew install node', linux: null }, url: 'https://nodejs.org/en/download' },
  { name: 'Rust (cargo)', cmd: 'cargo --version', min: '1.75', required: true, why: 'Tauri backend + eval/sign tools',
    install: { win32: 'winget install -e --id Rustlang.Rustup', darwin: 'brew install rustup && rustup-init -y', linux: "curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y" }, url: 'https://rustup.rs' },
  { name: 'Git', cmd: 'git --version', required: true, why: 'fetch git dependencies',
    install: { win32: 'winget install -e --id Git.Git', darwin: 'brew install git', linux: null }, url: 'https://git-scm.com/downloads' },
  { name: 'Ollama', cmd: 'ollama --version', required: false, why: 'local pack evals (optional)', install: { win32: 'winget install -e --id Ollama.Ollama', darwin: 'brew install ollama', linux: 'curl -fsSL https://ollama.com/install.sh | sh' }, url: 'https://ollama.com/download' },
];
// Tauri also needs OS libraries (WebView2 on Windows, webkit2gtk on Linux): https://v2.tauri.app/start/prerequisites/

const args = new Set(process.argv.slice(2));
const YES = args.has('--yes');
const CHECK = args.has('--check') || (!process.stdin.isTTY && !YES); // never auto-install without a human or --yes
const ver = (s) => (s.match(/(\d+)\.(\d+)(?:\.(\d+))?/) || []).slice(1).map((n) => +n || 0);
const gte = (a, b) => { for (let i = 0; i < 3; i++) { if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0); } return true; };
const probe = (t) => { const r = spawnSync(t.cmd, { shell: true, encoding: 'utf8' }); if (r.status !== 0) return { ok: false, why: 'not found' };
  const v = ver((r.stdout || '') + (r.stderr || '')); return t.min && !gte(v, ver(t.min)) ? { ok: false, why: `found ${v.join('.')}, need >= ${t.min}` } : { ok: true, v: v.join('.') }; };

const rl = CHECK || YES ? null : createInterface({ input: process.stdin, output: process.stdout });
const ask = async (q, d) => { if (!rl) return d; const a = (await rl.question(q)).trim().toLowerCase(); return a || d; };
let missingRequired = 0;

for (const t of TOOLS) {
  const p = probe(t);
  if (p.ok) { console.log(`  ok   ${t.name} ${p.v}`); continue; }
  console.log(`  MISSING ${t.name} (${p.why}) — ${t.why}${t.required ? '' : ' [optional]'}`);
  if (CHECK) { if (t.required) missingRequired++; continue; }
  const cmd = t.install[process.platform];
  const opts = [cmd ? `[i] install now: ${cmd}` : null, `[u] open instructions: ${t.url}`, t.required ? null : '[s] skip', '[q] quit'].filter(Boolean);
  console.log('      ' + opts.join('\n      '));
  const ans = YES ? (cmd ? 'i' : 'q') : await ask(`      choose (default ${cmd ? 'i' : 'u'}): `, cmd ? 'i' : 'u');
  if (ans === 'i' && cmd) { const r = spawnSync(cmd, { shell: true, stdio: 'inherit' }); if (r.status !== 0 || !probe(t).ok) { console.log('      install did not complete; you may need to restart your terminal, then re-run this script.'); if (t.required) missingRequired++; } }
  else if (ans === 's' && !t.required) continue;
  else if (ans === 'u') { console.log(`      see ${t.url}, then re-run: node scripts/prereqs.mjs`); if (t.required) missingRequired++; }
  else { console.log('      aborted.'); rl?.close(); process.exit(1); }
}
rl?.close();
console.log(missingRequired ? `\n${missingRequired} required tool(s) still missing.` : '\nAll prerequisites satisfied.');
process.exit(missingRequired ? 1 : 0);
