'use strict';

// Selector priority resolution. Converts a selector object (which may carry
// several keys) into a normalized descriptor:
//   { kind, value, name?, fallbacks: [ {kind, value, name?}, ... ] }
// `kind` is the highest-priority key present; fallbacks are the rest in order.

const PRIORITY = [
  'testId',
  'semanticsLabel',
  'selector',
  'translationKey',
  'role',
  'label',
  'placeholder',
  'text',
  'css',
];

// translator: optional Translator; variables: optional VariableScope.
// When a translationKey is present it is resolved to text and represented as a
// role/text descriptor so replay/codegen never depend on the raw key.
function describe(sel, { translator, variables } = {}) {
  if (sel == null) throw new Error('selector is null');
  if (typeof sel === 'string') sel = { selector: sel };

  const present = PRIORITY.filter((k) => sel[k] != null);
  if (present.length === 0) {
    throw new Error(`selector has no recognized keys: ${JSON.stringify(sel)}`);
  }

  const descriptors = present.map((kind) => toDescriptor(kind, sel, { translator, variables }));
  const [primary, ...fallbacks] = descriptors;
  primary.fallbacks = fallbacks;
  return primary;
}

function toDescriptor(kind, sel, { translator, variables }) {
  const resolve = (v) => (variables ? variables.resolve(v) : v);
  switch (kind) {
    case 'testId':
      return { kind: 'testId', value: resolve(sel.testId) };
    case 'selector':
      return { kind: 'css', value: resolve(sel.selector) };
    case 'translationKey': {
      const text = translator ? translator.resolve(sel.translationKey) : sel.translationKey;
      // prefer role+name when a role is given alongside, else fall back to text
      if (sel.role) return { kind: 'role', value: resolve(sel.role), name: text };
      return { kind: 'text', value: text };
    }
    case 'semanticsLabel':
      return { kind: 'semanticsLabel', value: resolve(sel.semanticsLabel) };
    case 'role':
      return { kind: 'role', value: resolve(sel.role), name: sel.name != null ? resolve(sel.name) : undefined };
    case 'label':
      return { kind: 'label', value: resolve(sel.label) };
    case 'placeholder':
      return { kind: 'placeholder', value: resolve(sel.placeholder) };
    case 'text':
      return { kind: 'text', value: resolve(sel.text) };
    case 'css':
      return { kind: 'css', value: resolve(sel.css) };
    default:
      throw new Error(`unknown selector kind: ${kind}`);
  }
}

// Human/debug string for reports.
function toLabel(desc) {
  if (desc.kind === 'role') return `role=${desc.value}${desc.name ? ` name="${desc.name}"` : ''}`;
  return `${desc.kind}=${desc.value}`;
}

// Playwright locator expression (used by codegen and replay).
// Returns a string like: page.getByTestId("save")
function toPlaywrightExpr(desc, pageVar = 'page') {
  const q = (s) => JSON.stringify(String(s));
  switch (desc.kind) {
    case 'testId':
      return `${pageVar}.getByTestId(${q(desc.value)})`;
    case 'role':
      return desc.name != null
        ? `${pageVar}.getByRole(${q(desc.value)}, { name: ${q(desc.name)} })`
        : `${pageVar}.getByRole(${q(desc.value)})`;
    case 'label':
    case 'semanticsLabel':
      return `${pageVar}.getByLabel(${q(desc.value)})`;
    case 'placeholder':
      return `${pageVar}.getByPlaceholder(${q(desc.value)})`;
    case 'text':
      return `${pageVar}.getByText(${q(desc.value)})`;
    case 'css':
    default:
      return `${pageVar}.locator(${q(desc.value)})`;
  }
}

module.exports = { PRIORITY, describe, toDescriptor, toLabel, toPlaywrightExpr };
