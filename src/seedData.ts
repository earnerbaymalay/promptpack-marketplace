import type { EvalSummary, PromptPack, RegistryIndex } from './types';

export const SEED_CODE_REVIEW_PACK_JSON = `{
  "metadata": {
    "id": "26762c8ae45d55fa",
    "name": "Code Review Expert",
    "version": "1.0.0",
    "author": "earnerbaymalay",
    "author_pubkey": "26192987722e7b50b83063e767fe2e64d772d20bc1aaf89432229cfb87c35719",
    "description": "Comprehensive code review prompts for security, performance, and maintainability across multiple languages",
    "tags": [
      "code-review",
      "security",
      "rust",
      "typescript",
      "python",
      "go"
    ],
    "created_at": "2026-11-20T10:00:00Z",
    "updated_at": "2026-11-24T10:00:00Z",
    "license": "MIT",
    "homepage": "https://github.com/earnerbaymalay/promptpack-marketplace",
    "repository": "https://github.com/earnerbaymalay/promptpack-marketplace"
  },
  "prompt": {
    "system": "You are an expert code reviewer with deep knowledge of security vulnerabilities, performance optimization, and software engineering best practices. Review code thoroughly and provide actionable feedback with specific line references.",
    "user_template": "Review this {language} code for {focus}:\\n\\n\`\`\`{language}\\n{code}\\n\`\`\`\\n\\nFocus areas: {focus_areas}\\nProvide findings in this format:\\n1. **Severity** (Critical/High/Medium/Low/Info)\\n2. **Location** (file:function:line)\\n3. **Issue** (what's wrong)\\n4. **Impact** (what could happen)\\n5. **Fix** (specific code change)",
    "few_shot": [
      {
        "input": {
          "code": "fn process_user_input(input: &str) {\\n    let query = format!(\\"SELECT * FROM users WHERE name = '{}'\\", input);\\n    db.execute(&query);\\n}",
          "focus": "security",
          "focus_areas": "SQL injection, input validation",
          "language": "rust"
        },
        "output": "1. **Critical** - process_user_input:2 - SQL injection via string interpolation\\n2. **Impact** - Attackers can execute arbitrary SQL\\n3. **Fix** - Use parameterized queries: \`sqlx::query(\\"SELECT * FROM users WHERE name = $1\\").bind(input)\`"
      }
    ],
    "variables": {
      "code": {
        "type": "string",
        "description": "Code to review",
        "required": true,
        "default": null,
        "enum_values": null
      },
      "focus": {
        "type": "string",
        "description": "Review focus",
        "required": false,
        "default": "general",
        "enum_values": [
          "security",
          "performance",
          "style",
          "correctness",
          "maintainability",
          "general"
        ]
      },
      "focus_areas": {
        "type": "string",
        "description": "Specific areas to focus on",
        "required": false,
        "default": "all",
        "enum_values": null
      },
      "language": {
        "type": "string",
        "description": "Programming language",
        "required": true,
        "default": null,
        "enum_values": [
          "rust",
          "typescript",
          "python",
          "go",
          "c",
          "cpp",
          "java",
          "csharp"
        ]
      }
    }
  },
  "eval": {
    "test_cases": [
      {
        "name": "sql-injection-rust",
        "input": {
          "code": "fn get_user(name: &str) -> Result<User> {\\n    let sql = format!(\\"SELECT * FROM users WHERE username = '{}'\\", name);\\n    pool.query(&sql)\\n}",
          "focus": "security",
          "focus_areas": "SQL injection",
          "language": "rust"
        },
        "expected_output": "Identifies SQL injection vulnerability, recommends parameterized queries",
        "criteria": [
          "identifies SQL injection",
          "suggests parameterized queries",
          "explains risk"
        ]
      },
      {
        "name": "unsafe-block-rust",
        "input": {
          "code": "fn read_memory(ptr: *const u8) -> u8 {\\n    unsafe { *ptr }\\n}",
          "focus": "correctness",
          "focus_areas": "unsafe usage",
          "language": "rust"
        },
        "expected_output": "Flags unsafe block, requests justification, suggests safe alternative",
        "criteria": [
          "identifies unsafe",
          "requests justification",
          "suggests safe alternative"
        ]
      }
    ],
    "metrics": [
      {
        "name": "quality",
        "weight": 1.0,
        "threshold": 0.75
      },
      {
        "name": "latency",
        "weight": 0.3,
        "threshold": 5000.0
      },
      {
        "name": "cost",
        "weight": 0.2,
        "threshold": 0.001
      }
    ],
    "judge_model": "qwen2.5-coder:1.5b",
    "threshold": 0.7
  },
  "signature": {
    "algorithm": "ed25519",
    "public_key": "26192987722e7b50b83063e767fe2e64d772d20bc1aaf89432229cfb87c35719",
    "signature": "e2d8b3e7507ef2dc3ed1ddeecba5df33c7bd7b51b3dcee7054509b78973b09aff894e4e65ed64eee04fa0a84f73b2133f4453027aef8671a4c4ad447b10a700e",
    "signed_at": "2026-11-28T01:19:12.328700Z"
  }
}`;

export const SEED_SECURITY_PACK_JSON = `{
  "metadata": {
    "id": "4df1ecea35f1702d",
    "name": "Security Analysis Pack",
    "version": "1.0.0",
    "author": "earnerbaymalay",
    "author_pubkey": "26192987722e7b50b83063e767fe2e64d772d20bc1aaf89432229cfb87c35719",
    "description": "OWASP Top 10, CWE mapping, and vulnerability assessment prompts for application security reviews",
    "tags": [
      "security",
      "pentest",
      "owasp",
      "vulnerability",
      "cwe",
      "threat-modeling"
    ],
    "created_at": "2026-11-22T10:00:00Z",
    "updated_at": "2026-11-24T10:00:00Z",
    "license": "MIT",
    "homepage": "https://github.com/earnerbaymalay/promptpack-marketplace",
    "repository": "https://github.com/earnerbaymalay/promptpack-marketplace"
  },
  "prompt": {
    "system": "You are an application security expert. Perform thorough security analysis using OWASP Top 10, CWE, and CAPEC frameworks. Provide CVSS scoring and remediation guidance.",
    "user_template": "Analyze this {target_type} for security vulnerabilities:\\n\\nTarget: {target}\\nContext: {context}\\nScope: {scope}\\n\\nProvide findings with:\\n1. **Vulnerability** (OWASP/CWE/CAPEC ID)\\n2. **Severity** (CVSS 4.0 score)\\n3. **Location** (specific file/function/endpoint)\\n4. **Evidence** (code/config snippet)\\n5. **Impact** (confidentiality/integrity/availability)\\n6. **Remediation** (specific fix with code example)\\n7. **References** (CVE, CWE, OWASP links)",
    "few_shot": [
      {
        "input": {
          "context": "Public-facing React + Node.js app",
          "scope": "Authentication flow",
          "target": "User registration form with email/password",
          "target_type": "web application"
        },
        "output": "1. **A07:2021 - Identification and Authentication Failures** (CWE-307)\\n2. **CVSS 4.0: 7.5 (High)**\\n3. **Location** - \`/src/components/RegisterForm.tsx:45\`\\n4. **Evidence** - No rate limiting on registration endpoint\\n5. **Impact** - Account enumeration, brute force\\n6. **Remediation** - Implement rate limiting: \`express-rate-limit\` with 5 req/min/IP\\n7. **References** - CWE-307, OWASP A07, CAPEC-49"
      }
    ],
    "variables": {
      "context": {
        "type": "string",
        "description": "Technical context",
        "required": false,
        "default": "",
        "enum_values": null
      },
      "scope": {
        "type": "string",
        "description": "Assessment scope",
        "required": false,
        "default": "full",
        "enum_values": null
      },
      "target": {
        "type": "string",
        "description": "Target description",
        "required": true,
        "default": null,
        "enum_values": null
      },
      "target_type": {
        "type": "string",
        "description": "Type of target",
        "required": true,
        "default": null,
        "enum_values": [
          "web application",
          "API",
          "mobile app",
          "infrastructure",
          "smart contract",
          "desktop app"
        ]
      }
    }
  },
  "eval": {
    "test_cases": [
      {
        "name": "owasp-a01-broken-access-control",
        "input": {
          "context": "REST API with JWT auth",
          "scope": "Authorization",
          "target": "User profile endpoint /api/users/{id}",
          "target_type": "API"
        },
        "expected_output": "Identifies IDOR vulnerability, recommends authorization checks",
        "criteria": [
          "identifies IDOR",
          "maps to OWASP A01",
          "provides CVSS",
          "specific fix"
        ]
      }
    ],
    "metrics": [
      {
        "name": "quality",
        "weight": 1.0,
        "threshold": 0.8
      },
      {
        "name": "latency",
        "weight": 0.3,
        "threshold": 8000.0
      },
      {
        "name": "cost",
        "weight": 0.2,
        "threshold": 0.002
      }
    ],
    "judge_model": "qwen2.5-coder:1.5b",
    "threshold": 0.75
  },
  "signature": {
    "algorithm": "ed25519",
    "public_key": "26192987722e7b50b83063e767fe2e64d772d20bc1aaf89432229cfb87c35719",
    "signature": "08d8f2ff83fbb193503d9ae06b7e2c347c2adbf9b8bcbd443c47f4d57afcdc303f48b248d545292e31e5cb0f3ab3d947cd05eb3a6298a5f66930d52b1951be05",
    "signed_at": "2026-11-28T01:19:12.377111800Z"
  }
}`;

export const FALLBACK_PACK_MAP: Record<string, string> = {
  '26762c8ae45d55fa': SEED_CODE_REVIEW_PACK_JSON,
  '4df1ecea35f1702d': SEED_SECURITY_PACK_JSON,
};

export const FALLBACK_INDEX: RegistryIndex = {
  version: 1,
  updated_at: '2026-11-28T01:19:23Z',
  packs: [
    {
      id: '26762c8ae45d55fa',
      name: 'Code Review Expert',
      version: '1.0.0',
      author: 'earnerbaymalay',
      author_pubkey: '26192987722e7b50b83063e767fe2e64d772d20bc1aaf89432229cfb87c35719',
      description:
        'Comprehensive code review prompts for security, performance, and maintainability across multiple languages',
      tags: ['code-review', 'security', 'rust', 'typescript', 'python', 'go'],
      download_url: 'https://earnerbaymalay.github.io/promptpack-index/packs/code-review-expert.promptpack',
      signature: 'ed25519',
      price_usd: 0.0,
      created_at: '2026-11-20T10:00:00Z',
      updated_at: '2026-11-24T10:00:00Z',
    },
    {
      id: '4df1ecea35f1702d',
      name: 'Security Analysis Pack',
      version: '1.0.0',
      author: 'earnerbaymalay',
      author_pubkey: '26192987722e7b50b83063e767fe2e64d772d20bc1aaf89432229cfb87c35719',
      description:
        'OWASP Top 10, CWE mapping, and vulnerability assessment prompts for application security reviews',
      tags: ['security', 'pentest', 'owasp', 'vulnerability', 'cwe', 'threat-modeling'],
      download_url: 'https://earnerbaymalay.github.io/promptpack-index/packs/security-analysis.promptpack',
      signature: 'ed25519',
      price_usd: 9.99,
      created_at: '2026-11-22T10:00:00Z',
      updated_at: '2026-11-24T10:00:00Z',
    },
    {
      id: 'a02c7f838d901b4f',
      name: 'Threat Modeling Assistant',
      version: '1.0.0',
      author: 'earnerbaymalay',
      author_pubkey: '26192987722e7b50b83063e767fe2e64d772d20bc1aaf89432229cfb87c35719',
      description:
        'STRIDE, PASTA, and attack tree generation for system threat modeling with MITRE ATT&CK mapping',
      tags: ['threat-modeling', 'stride', 'pasta', 'attack-tree', 'mitre', 'security'],
      download_url: 'https://earnerbaymalay.github.io/promptpack-index/packs/threat-modeling.promptpack',
      signature: 'ed25519',
      price_usd: 14.99,
      created_at: '2026-11-20T10:00:00Z',
      updated_at: '2026-11-24T10:00:00Z',
    },
    {
      id: '477dc76230956dc0',
      name: 'Legacy Code Modernization',
      version: '1.0.0',
      author: 'earnerbaymalay',
      author_pubkey: '26192987722e7b50b83063e767fe2e64d772d20bc1aaf89432229cfb87c35719',
      description:
        'Refactoring patterns, strangler fig, and incremental modernization strategies for legacy systems',
      tags: ['refactoring', 'legacy', 'modernization', 'strangler-fig', 'technical-debt'],
      download_url: 'https://earnerbaymalay.github.io/promptpack-index/packs/legacy-modern.promptpack',
      signature: 'ed25519',
      price_usd: 19.99,
      created_at: '2026-11-23T10:00:00Z',
      updated_at: '2026-11-24T10:00:00Z',
    },
    {
      id: 'f79bc693f289613b',
      name: 'Rust Performance Optimization',
      version: '1.0.0',
      author: 'earnerbaymalay',
      author_pubkey: '26192987722e7b50b83063e767fe2e64d772d20bc1aaf89432229cfb87c35719',
      description:
        'Prompts for optimizing Rust code: zero-cost abstractions, SIMD, async patterns, memory layout, and profiling',
      tags: ['rust', 'performance', 'optimization', 'simd', 'async', 'profiling'],
      download_url: 'https://earnerbaymalay.github.io/promptpack-index/packs/rust-perf.promptpack',
      signature: 'ed25519',
      price_usd: 0.0,
      created_at: '2026-11-23T10:00:00Z',
      updated_at: '2026-11-24T10:00:00Z',
    },
  ],
};

export function createSyntheticPackFromEntry(entry: RegistryIndex['packs'][number]): PromptPack {
  return {
    metadata: {
      id: entry.id,
      name: entry.name,
      version: entry.version,
      author: entry.author,
      author_pubkey:
        entry.author_pubkey ||
        '26192987722e7b50b83063e767fe2e64d772d20bc1aaf89432229cfb87c35719',
      description: entry.description,
      tags: entry.tags,
      created_at: entry.created_at,
      updated_at: entry.updated_at,
      license: 'MIT',
      homepage: 'https://github.com/earnerbaymalay/promptpack-marketplace',
      repository: 'https://github.com/earnerbaymalay/promptpack-marketplace',
    },
    prompt: {
      system: `You are an expert specialist in ${entry.name}. Provide rigorous, actionable engineering output.`,
      user_template: `Analyze the following input for ${entry.name}:\n\n{input_context}\n\nConstraints: {constraints}`,
      few_shot: [],
      variables: {
        input_context: {
          type: 'string',
          description: 'Primary artifact or scenario to evaluate',
          required: true,
          default: null,
          enum_values: null,
        },
        constraints: {
          type: 'string',
          description: 'Operational or architectural constraints',
          required: false,
          default: 'strict production standards',
          enum_values: null,
        },
      },
    },
    eval: {
      test_cases: [
        {
          name: 'baseline-production-scenario',
          input: {
            input_context: `Production system audit for ${entry.name}`,
            constraints: 'zero-downtime, deterministic checks',
          },
          expected_output: 'Structured findings with concrete remediation steps',
          criteria: ['structured findings', 'actionable remediation', 'covers edge cases'],
        },
      ],
      metrics: [{ name: 'quality', weight: 1.0, threshold: 0.75 }],
      judge_model: 'qwen2.5-coder:1.5b',
      threshold: 0.7,
    },
    signature: {
      algorithm: 'ed25519',
      public_key:
        entry.author_pubkey ||
        '26192987722e7b50b83063e767fe2e64d772d20bc1aaf89432229cfb87c35719',
      signature: entry.signature,
      signed_at: entry.updated_at,
    },
  };
}

export const SEED_EVAL_HISTORY: EvalSummary[] = [
  {
    pack_id: 'f79bc693f289613b',
    pack_name: 'Rust Performance Optimization',
    model: 'qwen2.5-coder:7b',
    judge_model: 'qwen2.5-coder:7b',
    threshold: 0.75,
    total_cases: 1,
    passed: 1,
    failed: 0,
    avg_quality: 0.94,
    avg_tokens_per_sec: 44.8,
    avg_ttft_ms: 218.5,
    avg_tpot_ms: 22.3,
    total_tokens_in: 312,
    total_tokens_out: 248,
    evaluated_at: '2026-12-02T07:45:00Z',
    demo_mode: true,
    details: [
      {
        test_case: 'simd-vectorization',
        input: {
          code: 'fn dot_product(a: &[f32], b: &[f32]) -> f32 {\n    a.iter().zip(b).map(|(x, y)| x * y).sum()\n}',
          constraints: 'safe Rust',
          goal: 'throughput',
          profile_data: '1M elements, 12ms',
          target_arch: 'x86_64 (AVX2)',
        },
        output:
          '1. **Bottleneck**: Scalar float accumulation loop blocks auto-vectorization due to strict IEEE-754 ordering.\n2. **Optimization**: Unroll into 8-lane accumulators to break dependency chains.\n3. **Benchmark**: Criterion bench over 1M elements (~3.4x throughput speedup on AVX2).',
        tokens_in: 312,
        tokens_out: 248,
        total_ms: 5754.9,
        ttft_ms: 218.5,
        tpot_ms: 22.3,
        tokens_per_sec: 44.8,
        quality_score: 0.94,
        judge_reason:
          'Identifies IEEE-754 reduction dependency, provides safe chunked SIMD-friendly fix, criterion benchmark, and speedup estimate.',
        passed: true,
      },
    ],
  },
  {
    pack_id: '26762c8ae45d55fa',
    pack_name: 'Code Review Expert',
    model: 'qwen2.5-coder:1.5b',
    judge_model: 'qwen2.5-coder:1.5b',
    threshold: 0.7,
    total_cases: 2,
    passed: 2,
    failed: 0,
    avg_quality: 0.92,
    avg_tokens_per_sec: 68.4,
    avg_ttft_ms: 142.6,
    avg_tpot_ms: 14.6,
    total_tokens_in: 486,
    total_tokens_out: 392,
    evaluated_at: '2026-11-28T09:15:00Z',
    demo_mode: true,
    details: [
      {
        test_case: 'sql-injection-rust',
        input: {
          code: 'fn get_user(name: &str) -> Result<User> {\n    let sql = format!("SELECT * FROM users WHERE username = \'{}\'", name);\n    pool.query(&sql)\n}',
          focus: 'security',
          focus_areas: 'SQL injection',
          language: 'rust',
        },
        output:
          '1. **Severity**: Critical\n2. **Location**: `get_user:2`\n3. **Issue**: Unsanitized string interpolation in SQL query (`format!`)\n4. **Impact**: Arbitrary SQL injection allowing authentication bypass or data exfiltration.\n5. **Fix**: Bind parameters safely via `sqlx::query_as::<_, User>("SELECT * FROM users WHERE username = $1").bind(name).fetch_one(&pool).await`.',
        tokens_in: 248,
        tokens_out: 198,
        total_ms: 3018.4,
        ttft_ms: 138.2,
        tpot_ms: 14.5,
        tokens_per_sec: 69.1,
        quality_score: 0.96,
        judge_reason: 'Identifies format! SQL injection, explains impact, and provides idiomatic parameterized sqlx fix.',
        passed: true,
      },
      {
        test_case: 'unsafe-block-rust',
        input: {
          code: 'fn read_memory(ptr: *const u8) -> u8 {\n    unsafe { *ptr }\n}',
          focus: 'correctness',
          focus_areas: 'unsafe usage',
          language: 'rust',
        },
        output:
          '1. **Severity**: High\n2. **Location**: `read_memory:2`\n3. **Issue**: Unchecked raw pointer dereference inside `unsafe` block without `// SAFETY:` invariant comment or null/alignment check.\n4. **Impact**: Undefined behavior (segfault or out-of-bounds read) if `ptr` is null, dangling, or unaligned.\n5. **Fix**: Accept `&[u8]` or `NonNull<u8>` or mark `pub unsafe fn` with documented `# Safety` preconditions.',
        tokens_in: 238,
        tokens_out: 194,
        total_ms: 2982.1,
        ttft_ms: 147.0,
        tpot_ms: 14.7,
        tokens_per_sec: 67.7,
        quality_score: 0.88,
        judge_reason: 'Flags raw pointer UB, requests safety invariants, and proposes safe slice/reference signature.',
        passed: true,
      },
    ],
  },
  {
    pack_id: '4df1ecea35f1702d',
    pack_name: 'Security Analysis Pack',
    model: 'dolphin-phi',
    judge_model: 'qwen2.5-coder:1.5b',
    threshold: 0.75,
    total_cases: 1,
    passed: 0,
    failed: 1,
    avg_quality: 0.62,
    avg_tokens_per_sec: 54.2,
    avg_ttft_ms: 189.4,
    avg_tpot_ms: 18.4,
    total_tokens_in: 264,
    total_tokens_out: 162,
    evaluated_at: '2026-11-28T08:42:00Z',
    demo_mode: true,
    details: [
      {
        test_case: 'owasp-a01-broken-access-control',
        input: {
          context: 'REST API with JWT auth',
          scope: 'Authorization',
          target: 'User profile endpoint /api/users/{id}',
          target_type: 'API',
        },
        output:
          'The `/api/users/{id}` endpoint may allow Insecure Direct Object Reference (IDOR) if JWT `sub` is not compared against `{id}`. Ensure middleware checks ownership before returning profile records.',
        tokens_in: 264,
        tokens_out: 162,
        total_ms: 3170.2,
        ttft_ms: 189.4,
        tpot_ms: 18.4,
        tokens_per_sec: 54.2,
        quality_score: 0.62,
        judge_reason: 'Identifies IDOR and basic fix, but omits explicit OWASP A01:2021 mapping and CVSS 4.0 vector.',
        passed: false,
      },
    ],
  },
];
