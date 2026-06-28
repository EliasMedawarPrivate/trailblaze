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

function json(flag, name) {
  if (flag == null || flag === true) return undefined;
  try {
    return JSON.parse(flag);
  } catch (e) {
    log.error(`--${name} must be valid JSON. Got: ${flag}\n  ${e.message}`);
    process.exit(1);
  }
}

const HELP = `🔥 Trailblaze v${VERSION} — AI Playwright Testing & Recording System

The intelligence is Claude Code itself — there is NO LLM API in this tool.
Claude performs discovery/analysis/healing using its own browser + file tools and
drives these deterministic commands. Replay never needs Claude at all.

Usage: trailblaze <command> [id] [options]

Deterministic (no agent needed):
  init [--root <dir>]            Scaffold an /ai-tests folder
  list                          List specs and discovered tests
  replay <id> [--dry-run]       Run deterministic instructions (no AI ever)
  codegen <id>                  (Re)generate the Playwright *.spec.ts
  board                         Regenerate the board shell HTML

Authoring (used BY Claude during discovery — Claude supplies the decisions):
  start  <id> [--profile p] [--force]         Init an empty instruction file from a spec
  record <id> --action '<json>' [--step-id s] [--screenshot after] [--capture '<json>'] [--optional]
  record <id> --goto <path> [--step-id s]     Convenience for a goto step
  expect <id> --assert '<json>'               Append a top-level assertion

Triage & repair (used BY Claude — deterministic validate+version, no API):
  context <id> [--dry-run]                     Write a failure-context bundle to read
  heal    <id> --step <s> --action '<json>' [--add-wait '<json>'] [--cause c] [--confidence n] [--note "..."] [--dry-run]

Options: --root <dir>  --profile <name>  --dry-run  --headed  --seed <n>  --no-color
         -h/--help  --version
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
    log.info('Next: add a spec under specs/, then run discovery (the /trailblaze-discover skill).');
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
    case 'codegen':
      return cmdCodegen(ctx, id, args.flags);
    case 'start':
      return cmdStart(ctx, id, args.flags);
    case 'record':
      return cmdRecord(ctx, id, args.flags);
    case 'expect':
      return cmdExpect(ctx, id, args.flags);
    case 'context':
    case 'analyze':
      return cmdContext(ctx, id, args.flags);
    case 'heal':
      return cmdHeal(ctx, id, args.flags);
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
    seed: numFlag(flags.seed),
  });
  finishRun(ctx, result);
}

function cmdCodegen(ctx, id, flags) {
  requireId(id, 'codegen');
  require('./runner/authoring').writePlaywright(ctx, id);
}

function cmdStart(ctx, id, flags) {
  requireId(id, 'start');
  require('./runner/authoring').startInstruction(ctx, id, { profile: flags.profile, force: !!flags.force });
}

function cmdRecord(ctx, id, flags) {
  requireId(id, 'record');
  const authoring = require('./runner/authoring');
  let action = json(flags.action, 'action');
  if (!action && flags.goto && flags.goto !== true) action = { goto: flags.goto };
  if (!action) {
    log.error("record requires --action '<json>' (e.g. '{\"click\":{\"testId\":\"save\"}}') or --goto <path>");
    process.exit(1);
  }
  authoring.recordStep(ctx, id, {
    stepId: typeof flags['step-id'] === 'string' ? flags['step-id'] : undefined,
    action,
    screenshot: typeof flags.screenshot === 'string' ? flags.screenshot : flags.screenshot ? 'after' : undefined,
    capture: json(flags.capture, 'capture'),
    optional: !!flags.optional,
  });
}

function cmdExpect(ctx, id, flags) {
  requireId(id, 'expect');
  const assertion = json(flags.assert, 'assert');
  if (!assertion) {
    log.error("expect requires --assert '<json>' (e.g. '{\"visible\":{\"text\":\"Welcome\"}}')");
    process.exit(1);
  }
  require('./runner/authoring').recordExpect(ctx, id, assertion);
}

async function cmdContext(ctx, id, flags) {
  requireId(id, 'context');
  await require('./runner/analyze').failureContext(ctx, id, {
    profile: flags.profile,
    dryRun: !!flags['dry-run'],
    headless: !flags.headed,
  });
}

async function cmdHeal(ctx, id, flags) {
  requireId(id, 'heal');
  const heal = require('./runner/heal');
  const action = json(flags.action, 'action');
  if (!flags.step || flags.step === true || !action) {
    log.error("heal requires --step <stepId> and a repaired --action '<json>' (UI-only).");
    process.exit(1);
  }
  const outcome = await heal.heal(
    ctx,
    id,
    {
      stepId: flags.step,
      action,
      addWaitBefore: json(flags['add-wait'], 'add-wait'),
      cause: typeof flags.cause === 'string' ? flags.cause : undefined,
      confidence: numFlag(flags.confidence),
      note: typeof flags.note === 'string' ? flags.note : undefined,
    },
    { profile: flags.profile, dryRun: !!flags['dry-run'], headless: !flags.headed }
  );
  if (outcome.healed) {
    const replay = require('./runner/replay');
    const verified = await replay.runTest(ctx, id, { profile: flags.profile, dryRun: !!flags['dry-run'], headless: !flags.headed });
    verified.healing = { attempted: true, healed: true, version: outcome.version, changes: outcome.changes };
    finishRun(ctx, verified);
  } else {
    log.error(`not healed: ${outcome.reason}`);
    process.exitCode = 1;
  }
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

function numFlag(v) {
  return v != null && v !== true ? Number(v) : undefined;
}
function base(f) {
  return path.basename(f, '.yaml');
}

if (require.main === module) {
  main().catch((e) => {
    log.error(e.message);
    if (process.env.TRAILBLAZE_LOG === 'debug') console.error(e.stack);
    process.exit(1);
  });
}

module.exports = { main, parseArgs };
