#!/usr/bin/env node
import { isAbsolute, join, relative, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { AGENTS, detectAgents, findAgent, home, skillsDir } from '../lib/agents.mjs';
import { SKILL, compareVersions, inspect, installInto, packageVersion, removeFrom } from '../lib/installer.mjs';
import { UPDATE_COMMAND, availableUpdate, latestVersion, updateCheckDisabled } from '../lib/update-check.mjs';

const usage = `Ultimate Frontend ${packageVersion()}

Usage: ultimate-frontend <command> [options]

Commands
  install     Install the skill for one or more agents
  update      Update every installed copy found for this project and your user
  list        Show installed copies and their versions
  uninstall   Remove the skill from the chosen agents
  check       Check npm for a newer release
  agents      List supported agents and their skill folders

Options
  -a, --agent NAME   Agent to use; repeat or separate with commas
      --all          All supported agents
  -g, --global       Your user's skill folders, shared by every project
  -p, --project      This project's skill folders (default for install)
      --dir PATH     Project root (default: current directory)
      --force        Replace or delete a copy with local edits; install keeps a backup
      --dry-run      Show what would change and write nothing
      --no-update-check  Do not ask npm for a newer release

Run without --agent in a terminal to choose interactively.
Agents: ${AGENTS.map((a) => a.id).join(', ')}.`;

const COMMANDS = new Set(['install', 'update', 'list', 'uninstall', 'check', 'agents']);

function parse(argv) {
  const opts = { agents: [], dir: process.cwd() };
  let command;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = () => {
      if (i + 1 >= argv.length) throw new Error(`${arg} needs a value.\n\n${usage}`);
      return argv[++i];
    };
    if (arg === '-a' || arg === '--agent') opts.agents.push(...value().split(','));
    else if (arg.startsWith('--agent=')) opts.agents.push(...arg.slice(8).split(','));
    else if (arg === '--all') opts.all = true;
    else if (arg === '-g' || arg === '--global') opts.global = true;
    else if (arg === '-p' || arg === '--project') opts.project = true;
    else if (arg === '--dir') opts.dir = resolve(value());
    else if (arg === '--force') opts.force = true;
    else if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--no-update-check') opts.noUpdateCheck = true;
    else if (arg === '-h' || arg === '--help') opts.help = true;
    else if (arg === '-v' || arg === '--version') opts.version = true;
    else if (!command && COMMANDS.has(arg)) command = arg;
    else throw new Error(`Unknown argument: ${arg}\n\n${usage}`);
  }
  opts.agents = [...new Set(opts.agents.map((name) => {
    const agent = findAgent(name);
    if (!agent) throw new Error(`Unknown agent: ${name}. Run "ultimate-frontend agents" for the list.`);
    return agent;
  }))];
  return { command, opts };
}

/** Reads answers one line at a time, including lines typed ahead of the prompt. */
function prompter() {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const lines = rl[Symbol.asyncIterator]();
  return {
    async ask(question) {
      rl.setPrompt(question);
      rl.prompt();
      const { value, done } = await lines.next();
      return done ? null : value.trim();
    },
    close: () => rl.close(),
  };
}

const tilde = (p) => (p.startsWith(home()) ? '~' + p.slice(home().length) : p);
const shown = (p) => {
  const rel = relative(process.cwd(), p);
  return rel && !rel.startsWith('..') && !isAbsolute(rel) ? rel : tilde(p);
};

async function chooseInteractively(opts, verb) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error(`No interactive terminal. Specify an agent, e.g. ${verb} --agent claude.`);
  }
  const detected = new Set(detectAgents());
  const ids = AGENTS.map((a) => a.id);
  const width = Math.max(...ids.map((id) => id.length));
  console.log(`${verb === 'install' ? 'Install' : 'Remove'} Ultimate Frontend (project: ${opts.dir})\n`);
  AGENTS.forEach((a, i) => {
    const mark = detected.has(a) ? '  (detected)' : '';
    console.log(`  ${String(i + 1).padStart(2)}. ${a.id.padEnd(width)}  ${a.project}/   ~/${a.global}/${mark}`);
  });
  const p = prompter();
  try {
    let agents = null;
    while (!agents) {
      const line = await p.ask('\nChoose numbers or names, separated by commas, or "all" (Enter to cancel): ');
      if (!line) return [];
      if (line.toLowerCase() === 'all') {
        agents = AGENTS;
        break;
      }
      const picked = line.split(/[\s,]+/).filter(Boolean).map((v) => (/^\d+$/.test(v) ? AGENTS[Number(v) - 1] : findAgent(v)));
      if (picked.every(Boolean)) agents = [...new Set(picked)];
      else console.error('Unknown selection. Choose from the agents listed above.');
    }
    if (!opts.global && !opts.project) {
      for (;;) {
        const line = await p.ask('Where? 1. this project  2. global, for every project  3. both (Enter = 1): ');
        if (line === null || line === '' || line === '1') opts.project = true;
        else if (line === '2') opts.global = true;
        else if (line === '3') opts.project = opts.global = true;
        else {
          console.error('Choose 1, 2 or 3.');
          continue;
        }
        break;
      }
    }
    return agents;
  } finally {
    p.close();
  }
}

function scopes(opts, defaults) {
  if (!opts.global && !opts.project) return defaults;
  return [...(opts.project ? ['project'] : []), ...(opts.global ? ['global'] : [])];
}

/** One target per skills folder: several agents can read the same folder, e.g. .agents/skills. */
function targets(agents, scopeList, projectRoot) {
  const byDir = new Map();
  for (const scope of scopeList) {
    for (const agent of agents) {
      const dir = skillsDir(agent, scope, projectRoot);
      if (!byDir.has(dir)) byDir.set(dir, { dir, scope, agents: [] });
      byDir.get(dir).agents.push(agent.id);
    }
  }
  return [...byDir.values()];
}

function report(r, agents) {
  const who = agents ? `  [${agents.join(', ')}]` : '';
  const where = shown(r.dest);
  const done = (verb) => (r.dryRun ? `Would be ${verb}` : verb[0].toUpperCase() + verb.slice(1));
  switch (r.action) {
    case 'installed': return console.log(`${done('installed')}: ${where} ${r.to}${who}`);
    case 'current': return console.log(`Already installed: ${where} ${r.to}${who}`);
    case 'updated': return console.log(`${done('updated')}: ${where} ${r.from} -> ${r.to}${who}`);
    case 'replaced': return console.log(`${done('replaced')}: ${where} ${r.to}${who}\n  Previous copy: ${shown(r.backup)}`);
    case 'removed': return console.log(`${done('removed')}: ${where}${who}`);
    case 'blocked': return console.error(`Skipped: ${where} ${r.reason}`);
    default: return undefined;
  }
}

async function install(opts) {
  const agents = opts.all ? AGENTS : opts.agents.length ? opts.agents : await chooseInteractively(opts, 'install');
  if (!agents.length) return console.log('Cancelled. Nothing installed.'), 0;
  let failed = 0;
  let changed = 0;
  for (const t of targets(agents, scopes(opts, ['project']), opts.dir)) {
    try {
      const r = installInto(t.dir, { scope: t.scope, projectRoot: opts.dir, force: opts.force, dryRun: opts.dryRun });
      report(r, t.agents);
      if (r.action === 'blocked') failed++;
      else if (r.action !== 'current') changed++;
    } catch (err) {
      failed++;
      console.error(`Failed: ${shown(join(t.dir, SKILL))} ${err.message}`);
    }
  }
  if (changed && !opts.dryRun) console.log('Reload your agent to pick up the skill.');
  return failed ? 1 : 0;
}

/** Every copy found in the chosen scopes, grouped by folder. */
function findInstalls(opts) {
  const agents = opts.all || !opts.agents.length ? AGENTS : opts.agents;
  return targets(agents, scopes(opts, ['project', 'global']), opts.dir)
    .map((t) => ({ ...t, dest: join(t.dir, SKILL), state: inspect(join(t.dir, SKILL)) }))
    .filter((t) => t.state.kind !== 'missing');
}

function list(opts) {
  const found = findInstalls(opts);
  if (!found.length) console.log('No installed copies found. Run "ultimate-frontend install".');
  const current = packageVersion();
  for (const t of found) {
    const v = t.state.version;
    const status = {
      current: v,
      clean: v && compareVersions(v, current) < 0 ? `${v}, update available` : v,
      modified: `${v ?? 'unknown version'}, edited locally`,
      foreign: 'a different skill in this folder',
      link: 'link, managed by hand',
      'not-dir': 'a file, not a folder',
    }[t.state.kind];
    console.log(`${t.scope.padEnd(7)}  ${shown(t.dest)}  ${status}  [${t.agents.join(', ')}]`);
  }
  return { code: 0, versions: found.map((t) => t.state.version) };
}

async function update(opts) {
  const found = findInstalls(opts);
  if (!found.length) return console.log('No installed copies found. Run "ultimate-frontend install".'), 0;
  let failed = 0;
  for (const t of found) {
    if (t.state.kind === 'link') {
      console.log(`Skipped: ${shown(t.dest)} is a link, managed by hand`);
      continue;
    }
    try {
      const r = installInto(t.dir, { scope: t.scope, projectRoot: opts.dir, force: opts.force, dryRun: opts.dryRun, onlyExisting: true });
      report(r, t.agents);
      if (r.action === 'blocked') failed++;
    } catch (err) {
      failed++;
      console.error(`Failed: ${shown(t.dest)} ${err.message}`);
    }
  }
  return failed ? 1 : 0;
}

async function uninstall(opts) {
  const agents = opts.all ? AGENTS : opts.agents.length ? opts.agents : await chooseInteractively(opts, 'uninstall');
  if (!agents.length) return console.log('Cancelled. Nothing removed.'), 0;
  let failed = 0;
  let removed = 0;
  for (const t of targets(agents, scopes(opts, ['project']), opts.dir)) {
    const r = removeFrom(t.dir, { force: opts.force, dryRun: opts.dryRun });
    if (r.action === 'missing') continue;
    const others = AGENTS.filter((a) => !t.agents.includes(a.id) && skillsDir(a, t.scope, opts.dir) === t.dir).map((a) => a.id);
    report(r, t.agents);
    if (r.action === 'removed') {
      removed++;
      if (others.length) console.log(`  This folder is also read by: ${others.join(', ')}`);
    } else failed++;
  }
  if (!removed && !failed) console.log('Nothing to remove.');
  return failed ? 1 : 0;
}

async function check() {
  const latest = await latestVersion({ fresh: true, timeoutMs: 5000 });
  const current = packageVersion();
  if (!latest) return console.error(`Running ${current}. Could not reach the npm registry.`), 1;
  if (compareVersions(latest, current) > 0) console.log(`Update available: ${current} -> ${latest}\nRun: ${UPDATE_COMMAND}`);
  else console.log(`Up to date: ${current}`);
  return 0;
}

function agents(opts) {
  const detected = new Set(detectAgents());
  const width = Math.max(...AGENTS.map((a) => a.id.length));
  console.log(`${'agent'.padEnd(width)}  ${'project folder'.padEnd(26)}  global folder`);
  for (const a of AGENTS) {
    const g = tilde(skillsDir(a, 'global', opts.dir));
    console.log(`${a.id.padEnd(width)}  ${(a.project + '/').padEnd(26)}  ${g}/${detected.has(a) ? '  (detected)' : ''}`);
  }
  return 0;
}

async function notify(versions = []) {
  if (updateCheckDisabled()) return;
  const update = await availableUpdate(versions);
  if (update) console.error(`\nUltimate Frontend ${update.latest} is available (you have ${update.oldest}).\nUpdate: ${UPDATE_COMMAND}`);
}

async function main() {
  const { command, opts } = parse(process.argv.slice(2));
  if (opts.version) return console.log(packageVersion()), 0;
  if (opts.help) return console.log(usage), 0;
  if (!command) return console.error(usage), 1;
  if (opts.noUpdateCheck) process.env.ULTIMATE_FRONTEND_NO_UPDATE_CHECK = '1';
  switch (command) {
    case 'install': {
      const code = await install(opts);
      await notify();
      return code;
    }
    case 'update': {
      const code = await update(opts);
      await notify();
      return code;
    }
    case 'list': {
      const { code, versions } = list(opts);
      await notify(versions);
      return code;
    }
    case 'uninstall': return uninstall(opts);
    case 'check': return check();
    case 'agents': return agents(opts);
  }
}

try {
  process.exitCode = await main();
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
}

