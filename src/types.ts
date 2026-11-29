export interface PackMetadata {
  id: string;
  name: string;
  version: string;
  author: string;
  author_pubkey: string;
  description: string;
  tags: string[];
  created_at: string;
  updated_at: string;
  license: string;
  homepage?: string | null;
  repository?: string | null;
}

export interface FewShotExample {
  input: Record<string, string>;
  output: string;
}

export interface VariableSpec {
  type: string;
  description: string;
  required: boolean;
  default?: string | null;
  enum_values?: string[] | null;
}

export interface PromptContent {
  system: string;
  user_template: string;
  few_shot: FewShotExample[];
  variables: Record<string, VariableSpec>;
}

export interface EvalTestCase {
  name: string;
  input: Record<string, string>;
  expected_output?: string | null;
  criteria: string[];
}

export interface MetricSpec {
  name: string;
  weight: number;
  threshold: number;
}

export interface EvalConfig {
  test_cases: EvalTestCase[];
  metrics: MetricSpec[];
  judge_model: string;
  threshold: number;
}

export interface PackSignature {
  algorithm: string;
  public_key: string;
  signature: string;
  signed_at: string;
}

export interface PromptPack {
  metadata: PackMetadata;
  prompt: PromptContent;
  eval: EvalConfig;
  signature: PackSignature;
}

export interface EvalResult {
  test_case: string;
  input: Record<string, string>;
  output: string;
  tokens_in: number;
  tokens_out: number;
  total_ms: number;
  ttft_ms: number;
  tpot_ms: number;
  tokens_per_sec: number;
  quality_score: number | null;
  judge_reason: string;
  passed: boolean;
}

export interface EvalSummary {
  pack_id: string;
  pack_name: string;
  model: string;
  judge_model: string;
  threshold: number;
  total_cases: number;
  passed: number;
  failed: number;
  avg_quality: number;
  avg_tokens_per_sec: number;
  avg_ttft_ms: number;
  avg_tpot_ms: number;
  total_tokens_in: number;
  total_tokens_out: number;
  details: EvalResult[];
  evaluated_at: string;
  demo_mode?: boolean;
}

export interface PackIndexEntry {
  id: string;
  name: string;
  version: string;
  author: string;
  author_pubkey?: string;
  description: string;
  tags: string[];
  download_url: string;
  signature: string;
  price_usd: number | null;
  created_at: string;
  updated_at: string;
}

export interface RegistryIndex {
  version: number;
  updated_at: string;
  packs: PackIndexEntry[];
}

export interface SubmitPackRequest {
  pack_json: string;
  price_usd: number | null;
  creator_wallet: string | null;
}

export interface AppConfig {
  ollama_url: string;
  default_model: string;
  temperature: number;
  stripe_publishable_key: string | null;
  stripe_secret_key: string | null;
  stripe_webhook_secret: string | null;
  registry_url: string;
}

export interface PackInfo {
  id: string;
  name: string;
  version: string;
  author: string;
  description: string;
  cases: number;
  tags: string[];
  installed_at: string;
}

export interface CheckoutSessionRequest {
  pack_id: string;
  success_url: string;
  cancel_url: string;
  customer_email: string | null;
}

export interface CheckoutSessionResponse {
  session_id: string;
  url: string;
}

export interface VerificationReport {
  verified: boolean;
  pack: PromptPack | null;
  rawJson: string;
  fileName: string;
  computedId: string;
  idMatches: boolean;
  pubkeyMatches: boolean;
  engine: 'tauri-ed25519' | 'webcrypto-ed25519';
  error?: string;
}

export interface LicenseReceipt {
  pack_id: string;
  pack_name: string;
  session_id: string;
  download_token: string;
  amount_usd: number;
  customer_email: string;
  purchased_at: string;
  mode: 'stripe-live' | 'offline-demo';
}
