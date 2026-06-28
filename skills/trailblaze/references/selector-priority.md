# Selector priority

Trailblaze always prefers the most stable way to locate an element. A selector
object may carry several keys; the resolver builds a **descriptor**
`{ kind, value, name?, fallbacks: [...] }` where `kind` is the highest-priority key
present and `fallbacks` are the remaining keys in priority order. Replay tries the
primary, then each fallback.

## Priority (highest → lowest)

| # | Key | Playwright locator | Why |
|---|---|---|---|
| 1 | `testId` | `page.getByTestId(v)` | Decoupled from copy/markup; the gold standard. |
| 2 | `selector` | `page.locator(v)` | Explicit author intent (id/attribute). |
| 3 | `translationKey` | resolve → text, then `getByRole`/`getByText` | Locale-independent text. |
| 4 | `role` (+ `name`) | `page.getByRole(role, { name })` | Accessibility tree is stable & semantic. |
| 5 | `label` | `page.getByLabel(v)` | Stable for form fields. |
| 6 | `placeholder` | `page.getByPlaceholder(v)` | Fairly stable for inputs. |
| 7 | `text` | `page.getByText(v)` | Couples to visible copy — fragile. |
| 8 | `css` | `page.locator(v)` | Last resort; brittle to markup change. |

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

## Guidance

- Discovery emits the **highest-stability** selector it can derive, and records
  one or two fallbacks to make later auto-healing cheaper.
- Auto-healing prefers to repair *down* the list only when necessary, and prefers
  re-deriving a `testId`/`role` over falling back to `text`/`css`.
- Tests should not depend on visible text; use `testId` or `translationKey`.
