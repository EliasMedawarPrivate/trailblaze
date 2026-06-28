#!/usr/bin/env node
'use strict';

const path = require('path');
const fsu = require('./util/fs');
const log = require('./util/log');
const configMod = require('./core/config');
const scaffold = require('./core/scaffold');
const report = require('./report/report');
const board = require('./report/board');

const VERSION = require('../package.json').version;

function parseArgs(argv) {
  const args = { _: [], flags: {} };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) {
        args.flags[key] = true;
      } else {
        args.flags[key] = next;
        i++;
      }
    } else {
      args._.push(a);
    }
  }
  return args;
}

const HELP = `🔥 Trailblaze v${VERSION} — AI Playwright Testing & Recording System

Usage: trailblaze <command> [id] [options]

Commands:
  init [--root <dir>]            Scaffold an /ai-tests folder
  list                          List specs and discovered tests
  discover <id>                 AI records a deterministic test (needs API key + browser)
  replay <id>                   Run deterministically (no AI)
  analyze <id>                  AI explains a failure (read-only)
  heal <id>                     AI repairs a failed test, validates + versions it
  report                        Regenerate the run-history index
  board                         Regenerate the board shell HTML
  codegen <id>                  (Re)generate the Playwright test from instructions

Options:
  --root <dir>                  Project root to search for /ai-tests (default: cwd)
  --profile <name>              Browser profile (admin|userA|userB|…)
  --dry-run                     Simulate replay without a browser (validation)
  --headed                      Run with a visible browser (discover/replay)
  --reusable                    Treat <id> as a reusable spec (discover)
  --seed <n>                    RNG seed for {{random.*}} (deterministic data)
  --no-color                    Disable colored output
  -h, --help, --version
`;

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0];
  const id = args._[1];

  if (args.flags.version) return console.log(VERSION);
  if (!cmd || cmd === 'help' || args.flags.help || args.flags.h) return console.log(HELP);

  const projectRoot = args.flags.root ? path.resolve(args.flags.root) : process.cwd();

  if (cmd === 'init') {
    const root = scaffold.init(projectRoot);
    log.ok(`Initialized ${path.relative(process.cwd(), root) || root}`);
    log.info('Next: add a spec under specs/, then `trailblaze discover <id>`.');
    return;
  }

  const root = configMod.findRoot(projectRoot);
  if (!root) {
    log.error('No /ai-tests folder found. Run `trailblaze init` first.');
    process.exit(1);
  }
  const ctx = configMod.load(root);

  switch (cmd) {
    case 'list':
      return cmdList(ctx);
    case 'replay':
      return cmdReplay(ctx, id, args.flags);
    case 'discover':
      return cmdDiscover(ctx, id, args.flags);
    case 'analyze':
      return cmdAnalyze(ctx, id, args.flags);
    case 'heal':
      return cmdHeal(ctx, id, args.flags);
    case 'codegen':
      return cmdCodegen(ctx, id, args.flags);
    case 'report':
      log.ok('Run history is regenerated after each run (reports/index.html).');
      return;
    case 'board':
      fsu.writeText(path.join(ctx.dir('board'), 'index.html'), board.renderBoardShell());
      log.ok('Regenerated board/index.html');
      return;
    default:
      log.error(`Unknown command: ${cmd}`);
      console.log(HELP);
      process.exit(1);
  }
}

function requireId(id, cmd) {
  if (!id) {
    log.error(`${cmd} requires a test id. e.g. \`trailblaze ${cmd} login\``);
    process.exit(1);
  }
}

function cmdList(ctx) {
  const specs = fsu.listFiles(ctx.dir('specs'), '.yaml').map(base);
  const reusable = fsu.listFiles(ctx.dir('reusable'), '.yaml').map(base);
  const instr = fsu.listFiles(ctx.dir('instructions'), '.yaml').map(base);
  log.title('Specs');
  log.info(specs.length ? specs.join(', ') : '(none)');
  log.title('Reusable');
  log.info(reusable.length ? reusable.join(', ') : '(none)');
  log.title('Discovered (deterministic)');
  log.info(instr.length ? instr.join(', ') : '(none)');
}

async function cmdReplay(ctx, id, flags) {
  requireId(id, 'replay');
  const replay = require('./runner/replay');
  const result = await replay.runTest(ctx, id, {
    profile: flags.profile,
    dryRun: !!flags['dry-run'],
    headless: !flags.headed,
    seed: flags.seed != null && flags.seed !== true ? Number(flags.seed) : undefined,
  });
  finishRun(ctx, result);
}

async function cmdDiscover(ctx, id, flags) {
  requireId(id, 'discover');
  const discover = require('./runner/discover');
  const { result } = await discover.discover(ctx, id, {
    profile: flags.profile,
    headless: !flags.headed,
    reusable: !!flags.reusable,
    seed: flags.seed != null && flags.seed !== true ? Number(flags.seed) : undefined,
  });
  finishRun(ctx, result);
}

async function cmdAnalyze(ctx, id, flags) {
  requireId(id, 'analyze');
  const analyze = require('./runner/analyze');
  await analyze.analyze(ctx, id, { profile: flags.profile, headless: !flags.headed });
}

async function cmdHeal(ctx, id, flags) {
  requireId(id, 'heal');
  const heal = require('./runner/heal');
  const replay = require('./runner/replay');
  const result = await replay.runTest(ctx, id, { profile: flags.profile, headless: !flags.headed });
  if (result.status === 'passed') {
    result.healing = { attempted: false };
    finishRun(ctx, result);
    log.ok(`${id} passed — no healing needed.`);
    return;
  }
  const outcome = await heal.heal(ctx, id, { result, profile: flags.profile, headless: !flags.headed });
  result.healing = Object.assign({ attempted: true }, outcome);
  if (outcome.healed) {
    // re-run on the healed version to show green
    const verified = await replay.runTest(ctx, id, { profile: flags.profile, headless: !flags.headed });
    verified.healing = Object.assign({ attempted: true }, outcome);
    finishRun(ctx, verified);
  } else {
    finishRun(ctx, result);
  }
}

function cmdCodegen(ctx, id, flags) {
  requireId(id, 'codegen');
  const specMod = require('./core/spec');
  const discover = require('./runner/discover');
  const instr = specMod.loadInstructions(ctx, id);
  if (!instr) {
    log.error(`no instructions for "${id}". Run discovery first.`);
    process.exit(1);
  }
  // rebuild from the raw instruction doc
  const doc = fsu.readYAML(instr._source);
  discover.writePlaywright(ctx, doc, id);
}

function finishRun(ctx, result) {
  const file = report.writeReport(ctx, result);
  board.update(ctx, result);
  const rel = path.relative(process.cwd(), file);
  if (result.status === 'passed') log.ok(`${result.id} ${result.status} in ${(result.durationMs / 1000).toFixed(2)}s`);
  else log.error(`${result.id} ${result.status}`);
  log.info(`report: ${rel}`);
  log.info(`board:  ${path.relative(process.cwd(), path.join(ctx.dir('board'), 'index.html'))}`);
  if (result.status === 'failed') process.exitCode = 1;
}

function base(f) {
  return path.basename(f, '.yaml');
}

main().catch((e) => {
  log.error(e.message);
  if (process.env.TRAILBLAZE_LOG === 'debug') console.error(e.stack);
  process.exit(1);
});
