# Trailblaze file schemas

This document is the canonical schema reference for every YAML/JSON file Trailblaze
reads or writes. The Skill owns these formats.

## 1. Spec — `specs/<id>.yaml`

Intent of a test. Steps may be free-text (pre-discovery) or structured actions.

```yaml
id: create_customer          # required, snake_case, unique, stable
name: Create Customer        # optional human label (defaults to id)
profile: admin               # optional, default "admin"; must exist in profiles.yaml
requires:                    # optional list of reusable ids, run first in order
  - login
data:                        # optional map of runtime variables
  companyName: "{{random.companyName}}"
  email: "{{random.email}}"
steps:                       # required, non-empty
  - Open CRM                 #   free text (discovery will structure these), OR
  - id: open                 #   a structured step (see §2)
    action: { goto: /crm }
expected:                    # optional list of assertions (see actions.md §expect)
  - visible: { text: "{{companyName}}" }
tags: [smoke, crm]           # optional, for filtering/board grouping
```

## 2. Deterministic instructions — `generated/instructions/<id>.yaml`

The LLM-free replay input. Same top-level shape as a spec, but every step is
structured: a stable `id`, exactly one `action`, and optional capture/options.

```yaml
id: create_customer
name: Create Customer
profile: admin
requires: [login]
data:
  companyName: "{{random.companyName}}"
meta:
  discoveredAt: "2026-06-28T15:07:00Z"
  discoveredBy: "claude-opus-4-8"
  baseURL: "http://localhost:3000"
steps:
  - id: open
    action: { goto: /customers }
  - id: new
    action: { click: { testId: new-customer, translationKey: customers.new } }
  - id: company
    action: { fill: { testId: company-name, value: "{{companyName}}" } }
    screenshot: after                 # before | after | both | "<name>"
  - id: save
    action: { click: { testId: save, translationKey: common.save } }
    capture:                          # store values for later steps/tests
      customerId: { fromAttribute: { selector: "[data-customer-id]", name: data-customer-id } }
expected:
  - visible: { text: "{{companyName}}" }
```

Step fields:

| Field | Required | Meaning |
|---|---|---|
| `id` | yes | Stable step id (used in reports, diffs, `{{steps.<id>.*}}`) |
| `action` | yes | Exactly one action object (see `actions.md`) |
| `screenshot` | no | `before` \| `after` \| `both` \| a checkpoint name |
| `timeout` | no | Override step timeout (ms) |
| `optional` | no | If `true`, failure does not fail the test |
| `capture` | no | Map of `varName -> capture-source` (see `actions.md §capture`) |

For Flutter web, selector objects may use `semanticsLabel`:

```yaml
steps:
  - id: sign_in
    action: { click: { semanticsLabel: "Sign in" } }
```

This remains a browser test and generates Playwright code. A Flutter `ValueKey` is
not automatically exposed as a browser `data-testid`; use `testId` only when the
web app deliberately emits one.

## 3. Healed instructions — `healed/<id>.v<N>.healed.yaml`

Same schema as §2 plus a `healing` block describing the repair:

```yaml
# ... identical step schema as generated/instructions ...
healing:
  baseVersion: 1
  version: 2
  healedAt: "2026-06-28T16:20:00Z"
  model: "claude-opus-4-8"
  confidence: 0.86                    # 0..1
  cause: selector-change              # see SKILL "Auto-healing rules"
  recommendation: "Auto-applied; review the new testId mapping."
  changes:
    - stepId: save
      field: action.click.testId
      from: save
      to: save-customer
  validated: true                     # replay of the healed version passed
```

The healer MUST NOT change anything under `expected:` (business assertions).

## 4. Config — `config/ai-tests.config.yaml`

```yaml
baseURL: "http://localhost:3000"
environment: local                    # local | ci | staging | ...
locale: en
defaultProfile: admin
timeouts:
  action: 15000
  navigation: 30000
ai:
  model: claude-opus-4-8              # used only by discover/analyze/heal
  maxTokens: 4096
artifacts:
  video: false                        # capture video (optional, heavier)
  trace: true
dirs:                                 # override defaults if needed (paths are relative to /ai-tests)
  specs: specs
  reusable: reusable
  instructions: generated/instructions
  playwright: generated/playwright
  healed: healed
  reports: reports
  board: board
  artifacts: artifacts
  data: data
```

## 5. Profiles — `config/profiles.yaml`

```yaml
profiles:
  admin:
    description: "Administrator account"
    storageDir: artifacts/profiles/admin   # isolated cookies/storage/session
    viewport: { width: 1440, height: 900 }
    # optional seed credentials referenced by reusable/login.yaml via {{static.*}}
  userA:
    description: "Standard user A"
    storageDir: artifacts/profiles/userA
  userB:
    description: "Standard user B"
    storageDir: artifacts/profiles/userB
```

## 6. Translations — `config/translations.yaml`

```yaml
locale: en
fallbackLocale: en
onMissingKey: error                   # error | warn | passthrough
translationFiles:
  - src/i18n/en.json
  - src/i18n/de.json
  - src/i18n/fr.json
```

Each translation file is a flat or nested JSON keyed by dotted keys, e.g.
`{ "common": { "save": "Save" } }` resolves `common.save`.

## 7. Test data — `data/test-data.yaml`

```yaml
static:
  adminEmail: "admin@example.com"
  adminPassword: "{{env.ADMIN_PASSWORD}}"   # {{env.*}} reads process.env
```

## 8. Runtime values — `data/runtime-values.json` (transient)

Written during runs; read by later steps/dependent tests.

```json
{
  "create_customer": {
    "vars": { "companyName": "Acme Wattle GmbH" },
    "steps": { "save": { "customerId": "c_1042" } }
  }
}
```

## 9. Board data — `board/board-data.json`

```json
{
  "updatedAt": "2026-06-28T15:07:00Z",
  "tests": [
    {
      "id": "create_customer",
      "name": "Create Customer",
      "profile": "admin",
      "status": "passed",
      "lastRun": "2026-06-28T15:07:00Z",
      "durationMs": 4210,
      "dependencies": ["login"],
      "reused": ["login"],
      "latestReport": "reports/runs/2026-06-28T15-07-00.html",
      "autoHealed": false,
      "healedVersion": 1,
      "unstable": false,
      "requiresReview": false
    }
  ]
}
```
