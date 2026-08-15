'use strict';

const sel = require('../core/selectors');

// Engines implement a uniform set of high-level ops used by replay.js.
// Two engines exist:
//   - createDryEngine: simulates everything (no browser) for wiring/validation
//   - createPlaywrightEngine: drives a real Playwright `page`
//
// Both accept already-resolved selector DESCRIPTORS (see core/selectors.js) and
// already-resolved string values (variables/translations expanded upstream).

// ----------------------------------------------------------- dry engine

function createDryEngine({ baseURL = '', failAt = null, captureValues = {} } = {}) {
  let url = baseURL || 'about:blank';
  const log = [];
  return {
    type: 'dry',
    async goto(path) {
      url = joinURL(baseURL, path);
      log.push(`goto ${url}`);
    },
    async reload() {},
    async back() {},
    async forward() {},
    async navigate(verb, value) {
      if (verb === 'goto') return this.goto(value);
      log.push(verb);
    },
    async interact(verb, desc /* , value, opts */) {
      maybeFail(verb, desc, failAt);
      log.push(`${verb} ${sel.toLabel(desc)}`);
    },
    async wait(/* verb, desc, state */) {},
    async assert(/* type, body, desc */) {
      return { ok: true };
    },
    async screenshot() {
      return null; // dry-run produces no image files
    },
    async capture(name /* , source */) {
      return captureValues[name] != null ? captureValues[name] : `dry-${name}`;
    },
    async url() {
      return url;
    },
    async dom() {
      return '<html><!-- dry-run: no DOM --></html>';
    },
    async logs() {
      return log.slice();
    },
    async close() {},
  };
}

function maybeFail(verb, desc, failAt) {
  if (!failAt) return;
  // failAt can be a step id matched upstream; here we accept a label substring
  if (typeof failAt === 'object' && failAt.label && sel.toLabel(desc).includes(failAt.label)) {
    throw new Error(`simulated failure on ${verb} ${sel.toLabel(desc)}`);
  }
}

// ----------------------------------------------------------- playwright engine

// page: a Playwright Page connected to Lightpanda over CDP.
function createPlaywrightEngine(page, { baseURL = '', timeout = 15000, screenshots = false } = {}) {
  const locatorFor = (desc) => {
    switch (desc.kind) {
      case 'testId':
        return page.getByTestId(desc.value);
      case 'role':
        return desc.name != null
          ? page.getByRole(desc.value, { name: desc.name })
          : page.getByRole(desc.value);
      case 'label':
        return page.getByLabel(desc.value);
      case 'placeholder':
        return page.getByPlaceholder(desc.value);
      case 'text':
        return page.getByText(desc.value);
      case 'css':
      default:
        return page.locator(desc.value);
    }
  };

  // Try the primary descriptor, then fallbacks, against an async op.
  const withFallback = async (desc, op) => {
    const candidates = [desc, ...(desc.fallbacks || [])];
    let lastErr;
    for (const cand of candidates) {
      try {
        return await op(locatorFor(cand), cand);
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error(`no working selector for ${sel.toLabel(desc)}`);
  };

  return {
    type: 'playwright',
    page,
    async goto(path) {
      await page.goto(joinURL(baseURL, path), { waitUntil: 'load' });
    },
    async reload() {
      await page.reload();
    },
    async back() {
      await page.goBack();
    },
    async forward() {
      await page.goForward();
    },
    async navigate(verb, value) {
      if (verb === 'goto') return this.goto(value);
      if (verb === 'reload') return this.reload();
      if (verb === 'back') return this.back();
      if (verb === 'forward') return this.forward();
    },
    async interact(verb, desc, value, opts = {}) {
      const t = opts.timeout || timeout;
      return withFallback(desc, async (loc) => {
        switch (verb) {
          case 'click':
            return loc.click({ timeout: t });
          case 'dblclick':
            return loc.dblclick({ timeout: t });
          case 'fill':
            return loc.fill(String(value ?? ''), { timeout: t });
          case 'type':
            return loc.pressSequentially(String(value ?? ''), { delay: opts.delay || 0, timeout: t });
          case 'press':
            return loc.press(opts.key, { timeout: t });
          case 'check':
            return loc.check({ timeout: t });
          case 'uncheck':
            return loc.uncheck({ timeout: t });
          case 'select':
            return loc.selectOption(opts.label ? { label: opts.label } : value, { timeout: t });
          case 'hover':
            return loc.hover({ timeout: t });
          case 'upload':
            if (opts.viaChooser) {
              // Some upload controls (Flutter web's file_picker among them) never
              // materialise a persistent <input type=file> for Playwright to target
              // directly — clicking the trigger opens a native chooser instead. The
              // listener must be armed before the click that opens it, or the event
              // fires and is missed.
              const [chooser] = await Promise.all([
                page.waitForEvent('filechooser', { timeout: t }),
                loc.click({ timeout: t }),
              ]);
              return chooser.setFiles(opts.files || []);
            }
            return loc.setInputFiles(opts.files || [], { timeout: t });
          case 'focus':
            return loc.focus({ timeout: t });
          case 'scrollIntoView':
            return loc.scrollIntoViewIfNeeded({ timeout: t });
          default:
            throw new Error(`unknown interaction verb: ${verb}`);
        }
      });
    },
    async wait(verb, desc, opts = {}) {
      const t = opts.timeout || timeout;
      if (verb === 'waitForURL') return page.waitForURL(desc, { timeout: t });
      if (verb === 'waitForTimeout') return page.waitForTimeout(desc);
      // waitFor on a selector
      return withFallback(desc, (loc) => loc.waitFor({ state: opts.state || 'visible', timeout: t }));
    },
    async assert(type, body, desc) {
      const t = timeout;
      try {
        switch (type) {
          case 'visible':
            await locatorFor(desc).first().waitFor({ state: 'visible', timeout: t });
            return { ok: true };
          case 'hidden':
            await locatorFor(desc).first().waitFor({ state: 'hidden', timeout: t });
            return { ok: true };
          case 'enabled':
            return { ok: await locatorFor(desc).first().isEnabled() };
          case 'disabled':
            return { ok: await locatorFor(desc).first().isDisabled() };
          case 'checked':
            return { ok: await locatorFor(desc).first().isChecked() };
          case 'text': {
            const txt = (await locatorFor(desc).first().textContent({ timeout: t })) || '';
            if (body.equals != null) return check(txt.trim() === String(body.equals), txt);
            if (body.contains != null) return check(txt.includes(String(body.contains)), txt);
            return { ok: txt.length > 0 };
          }
          case 'value': {
            const val = await locatorFor(desc).first().inputValue({ timeout: t });
            if (body.equals != null) return check(val === String(body.equals), val);
            if (body.contains != null) return check(val.includes(String(body.contains)), val);
            return { ok: true };
          }
          case 'count': {
            const n = await locatorFor(desc).count();
            return check(n === Number(body.equals), `count=${n}`);
          }
          case 'attribute': {
            const a = await locatorFor(desc).first().getAttribute(body.name);
            if (body.exists != null) return check(body.exists ? a != null : a == null, `attr=${a}`);
            if (body.equals != null) return check(a === String(body.equals), `attr=${a}`);
            return { ok: a != null };
          }
          case 'url': {
            const u = page.url();
            if (body.contains != null) return check(u.includes(String(body.contains)), u);
            if (body.equals != null) return check(u === String(body.equals), u);
            return { ok: true };
          }
          default:
            return { ok: false, error: `unknown assertion type: ${type}` };
        }
      } catch (e) {
        return { ok: false, error: e.message };
      }
    },
    async screenshot(path) {
      if (!screenshots) return null;
      await page.screenshot({ path, fullPage: false });
      return path;
    },
    async capture(name, source) {
      if (source.fromUrl) return page.url();
      if (source.fromText) {
        const d = sel.describe(source.fromText, {});
        return (await locatorFor(d).first().textContent()) || '';
      }
      if (source.fromAttribute) {
        const d = sel.describe(source.fromAttribute, {});
        return await locatorFor(d).first().getAttribute(source.fromAttribute.name);
      }
      return null;
    },
    async url() {
      return page.url();
    },
    async dom() {
      return page.content();
    },
    async logs() {
      return [];
    },
  };
}

function check(ok, actual) {
  return ok ? { ok: true } : { ok: false, error: `assertion failed (actual: ${actual})` };
}

function joinURL(base, path) {
  if (!path) return base;
  if (/^https?:\/\//i.test(path)) return path;
  if (!base) return path;
  return base.replace(/\/$/, '') + '/' + String(path).replace(/^\//, '');
}

module.exports = { createDryEngine, createPlaywrightEngine, joinURL };
