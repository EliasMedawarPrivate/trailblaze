# Selector priority

Trailblaze always prefers the most stable way to locate an element. A selector
object may carry several keys; the resolver builds a **descriptor**
`{ kind, value, name?, fallbacks: [...] }` where `kind` is the highest-priority key
present and `fallbacks` are the remaining keys in priority order. Replay tries the
primary, then each fallback.

## Priority (highest → lowest)

| # | Key | Playwright locator | Why |
|---|---|---|---|
| 1 | `testId` | `page.getByTestId(v)` | Decoupled from copy/markup when the app emits it. |
| 2 | `semanticsLabel` | `page.getByLabel(v)` | Flutter web's stable accessible label. |
| 3 | `selector` | `page.locator(v)` | Explicit author intent (id/attribute). |
| 4 | `translationKey` | resolve → text, then `getByRole`/`getByText` | Locale-independent text. |
| 5 | `role` (+ `name`) | `page.getByRole(role, { name })` | Accessibility tree is stable & semantic. |
| 6 | `label` | `page.getByLabel(v)` | Stable for form fields. |
| 7 | `placeholder` | `page.getByPlaceholder(v)` | Fairly stable for inputs. |
| 8 | `text` | `page.getByText(v)` | Couples to visible copy — fragile. |
| 9 | `css` | `page.locator(v)` | Last resort; brittle to markup change. |

## Examples

```yaml
# testId wins; role is a fallback if the testId disappears (heal candidate)
click: { testId: save, role: button, name: "Save" }
```

```yaml
# translationKey resolves to the localized string, matched by button role
click: { translationKey: common.save, role: button }
```

```yaml
# pure CSS — flagged as low-stability; discovery avoids emitting this when possible
click: { css: "form > div:nth-child(3) button" }
```

For Flutter web, `Semantics(label: "...")` is the application-side equivalent of
an accessible label. Flutter `ValueKey`s are widget-test identifiers and do not
become browser `data-testid` attributes by themselves.

## Guidance

- Discovery emits the **highest-stability** selector it can derive, and records
  one or two fallbacks to make later auto-healing cheaper.
- Auto-healing prefers to repair *down* the list only when necessary, and prefers
  re-deriving a `testId`/`role` over falling back to `text`/`css`.
- Tests should not depend on visible text; use `testId`, `semanticsLabel`, or
  `translationKey`.
