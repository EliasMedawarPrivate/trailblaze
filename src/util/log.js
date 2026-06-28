'use strict';

// Tiny dependency-free logger with levels and a few ANSI colors.
// Honors NO_COLOR and non-TTY by disabling colors.

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const c = (code, s) => (useColor ? `[${code}m${s}[0m` : s);

const palette = {
  gray: (s) => c('90', s),
  red: (s) => c('31', s),
  green: (s) => c('32', s),
  yellow: (s) => c('33', s),
  blue: (s) => c('34', s),
  cyan: (s) => c('36', s),
  bold: (s) => c('1', s),
};

let level = process.env.TRAILBLAZE_LOG || 'info'; // debug | info | warn | error | silent
const order = { debug: 0, info: 1, warn: 2, error: 3, silent: 4 };
function setLevel(l) {
  if (order[l] != null) level = l;
}
function enabled(l) {
  return order[l] >= order[level];
}

const log = {
  setLevel,
  colors: palette,
  debug: (...a) => enabled('debug') && console.error(palette.gray('· ' + a.join(' '))),
  info: (...a) => enabled('info') && console.log(a.join(' ')),
  step: (...a) => enabled('info') && console.log(palette.cyan('→ ') + a.join(' ')),
  ok: (...a) => enabled('info') && console.log(palette.green('✓ ') + a.join(' ')),
  warn: (...a) => enabled('warn') && console.error(palette.yellow('! ') + a.join(' ')),
  error: (...a) => enabled('error') && console.error(palette.red('✗ ') + a.join(' ')),
  title: (s) => enabled('info') && console.log('\n' + palette.bold(s)),
};

module.exports = log;
