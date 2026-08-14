# Supported actions

Every step has exactly one `action`. Selector objects use the keys in
`selector-priority.md`. `value` fields support `{{...}}` runtime variables.

## Navigation

```yaml
- id: open
  action: { goto: /customers }            # path is appended to baseURL; full URLs allowed
```

```yaml
action: { reload: true }
action: { back: true }
action: { forward: true }
```

## Interaction

```yaml
action: { click:    { testId: save } }
action: { dblclick: { role: button, name: Edit } }
action: { fill:     { testId: company-name, value: "{{companyName}}" } }
action: { type:     { selector: "#search", value: "acme", delay: 50 } }
action: { press:    { selector: "#search", key: Enter } }
action: { check:    { testId: terms } }
action: { uncheck:  { testId: newsletter } }
action: { select:   { testId: country, value: CH } }     # or { label: Switzerland }
action: { hover:    { role: menuitem, name: Account } }
action: { focus:    { selector: "#email" } }
action: { scrollIntoView: { testId: footer } }
```

## Waiting

```yaml
action: { waitFor:  { testId: spinner, state: hidden } }   # visible|hidden|attached|detached
action: { waitForURL: "**/customers/*" }
action: { waitForTimeout: 500 }                            # discouraged; prefer waitFor
```

## Assertions — `expect` (in steps) and `expected` (test-level)

`expected:` is a list of assertion objects. The healer never modifies these.

```yaml
expected:
  - visible:    { text: "{{companyName}}" }
  - hidden:     { testId: spinner }
  - text:       { testId: status, equals: "Active" }
  - text:       { testId: status, contains: "Activ" }
  - value:      { testId: company-name, equals: "{{companyName}}" }
  - count:      { selector: ".row", equals: 3 }
  - url:        { contains: "/customers" }
  - enabled:    { testId: save }
  - disabled:   { testId: save }
  - checked:    { testId: terms }
  - attribute:  { selector: "[data-customer-id]", name: data-customer-id, exists: true }
```

A step may also carry an inline `expect:` with the same grammar, asserted right
after the step's action.

## Capture — store values for later use

`capture` attaches to a step and writes into the run's variable scope
(`{{steps.<stepId>.<name>}}` and `data/runtime-values.json`).

```yaml
capture:
  customerId:
    fromAttribute: { selector: "[data-customer-id]", name: data-customer-id }
  shownName:
    fromText: { testId: customer-title }
  currentUrl:
    fromUrl: true
```

## Action ↔ Playwright mapping (codegen)

| Trailblaze action | Playwright |
|---|---|
| `goto: /x` | `await page.goto('<baseURL>/x')` |
| `click: {sel}` | `await locator(sel).click()` |
| `fill: {sel, value}` | `await locator(sel).fill(value)` |
| `press: {sel, key}` | `await locator(sel).press(key)` |
| `check/uncheck` | `.check()` / `.uncheck()` |
| `select: {sel, value}` | `.selectOption(value)` |
| `waitFor: {sel, state}` | `.waitFor({ state })` |
| `expect visible` | `await expect(locator(sel)).toBeVisible()` |
| `expect text equals` | `await expect(locator(sel)).toHaveText(...)` |
| `expect count` | `await expect(locator(sel)).toHaveCount(n)` |
| `expect url` | `await expect(page).toHaveURL(...)` |

`locator(sel)` is built from the selector descriptor following the priority order.

Lightpanda currently has no graphical renderer and does not support screenshots,
video, PDF generation, or file upload. Do not record those operations and do not
fall back to Chrome when a spec requests one; report the incompatibility.

## Flutter web notes

Trailblaze still emits and replays Playwright tests for Flutter web. Flutter's
canvas widgets become addressable through the browser only when their Semantics
tree is exposed. Use these selector forms when recording Flutter web actions:

```yaml
click: { semanticsLabel: "Sign in" }
fill: { semanticsLabel: "Email", value: "{{static.loginEmail}}" }
click: { role: button, name: "Continue" }
```

`semanticsLabel` maps to Playwright's accessible-label locator. `role` + `name`
maps to the browser accessibility role exposed by Flutter. A Flutter `Key` is not
automatically a browser `data-testid`; use `testId` only if the web app explicitly
renders one. If the semantics tree is absent, enable Flutter web accessibility in
the running page before recording and ask the app owner to add a `Semantics` label
for controls that remain unnamed.
