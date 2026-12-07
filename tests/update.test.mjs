import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { treeHash } from '../lib/installer.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const cli = join(root, 'bin/ultimate-frontend.mjs');
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const skill = 'ultimate-frontend';
// Paths print with the platform separator; compare them with forward slashes.
const slash = (text) => text.replace(/\\/g, '/');

function sandbox(t) {
  const dir = mkdtempSync(join(tmpdir(), 'uf-update-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const home = join(dir, 'home');
  const cwd = join(dir, 'project');
  mkdirSync(home);
  mkdirSync(cwd);
  // A minimal environment keeps CI, CLAUDE_CONFIG_DIR and the real home out of the run.
  // Windows still needs its temporary and system folders, or os.tmpdir() points at C:\Windows\Temp.
  const keep = ['PATH', 'SYSTEMROOT', 'COMSPEC', 'TEMP', 'TMP', 'TMPDIR', 'APPDATA', 'LOCALAPPDATA'];
  const env = { ...Object.fromEntries(keep.filter(k => process.env[k]).map(k => [k, process.env[k]])),
    HOME: home, USERPROFILE: home, ULTIMATE_FRONTEND_HOME: home, ULTIMATE_FRONTEND_NO_UPDATE_CHECK: '1' };
  const run = (...args) => {
    const r = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8', env });
    return { ...r, stdout: slash(r.stdout), stderr: slash(r.stderr) };
  };
  return { home, cwd, env, run };
}

const marker = (dir) => JSON.parse(readFileSync(join(dir, '.ultimate-frontend.json'), 'utf8'));
function setMarkerVersion(dir, v) {
  writeFileSync(join(dir, '.ultimate-frontend.json'), JSON.stringify({ ...marker(dir), version: v }));
}
/** Make an installed copy look like an untouched install of another release. */
function pretendRelease(dir, v) {
  writeFileSync(join(dir, 'references/interaction.md'), `content of ${v}`);
  writeFileSync(join(dir, '.ultimate-frontend.json'), JSON.stringify({ name: skill, version: v, hash: treeHash(dir) }));
}

test('installs for several agents in both scopes and writes each shared folder once', t => {
  const s = sandbox(t);
  const r = s.run('install', '-a', 'claude,codex,cline', '--agent', 'gemini-cli', '--global', '--project');
  assert.equal(r.status, 0, r.stderr);
  const dirs = [
    join(s.cwd, '.claude/skills', skill), join(s.cwd, '.agents/skills', skill), join(s.cwd, '.gemini/skills', skill),
    join(s.home, '.claude/skills', skill), join(s.home, '.agents/skills', skill), join(s.home, '.gemini/skills', skill),
  ];
  for (const dir of dirs) {
    assert.ok(existsSync(join(dir, 'SKILL.md')), dir);
    assert.ok(existsSync(join(dir, 'licenses')), dir);
    assert.equal(marker(dir).version, version);
  }
  assert.equal(r.stdout.match(/^Installed:/gm).length, 6);
  assert.match(r.stdout, /\.agents\/skills\/ultimate-frontend \S+ {2}\[codex, cline\]/);
  assert.match(s.run('install', '-a', 'claude', '-g').stdout, /Already installed/);
});

test('global installs honor CLAUDE_CONFIG_DIR and may go through a linked config folder', { skip: process.platform === 'win32' }, t => {
  const s = sandbox(t);
  const real = join(s.home, 'dotfiles/claude');
  mkdirSync(real, { recursive: true });
  symlinkSync(real, join(s.home, '.claude'));
  assert.equal(s.run('install', '-a', 'claude', '-g').status, 0);
  assert.ok(existsSync(join(real, 'skills', skill, 'SKILL.md')));

  const custom = join(s.home, 'custom-claude');
  const r = spawnSync(process.execPath, [cli, 'install', '-a', 'claude', '-g'], { cwd: s.cwd, encoding: 'utf8', env: { ...s.env, CLAUDE_CONFIG_DIR: custom } });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(join(custom, 'skills', skill, 'SKILL.md')));
});

test('update replaces untouched older copies, including ones from releases without a marker', t => {
  const s = sandbox(t);
  s.run('install', '-a', 'claude,cursor', '-g', '-p');
  const old = join(s.home, '.claude/skills', skill);
  pretendRelease(old, '0.1.0');
  // An install made by 0.6.0-0.7.2 had no marker; its content hash is known.
  const legacy = join(s.cwd, '.cursor/skills', skill);
  rmSync(join(legacy, '.ultimate-frontend.json'));

  const listed = s.run('list').stdout;
  assert.match(listed, /0\.1\.0, update available/);

  const r = s.run('update');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Updated: ~\/\.claude\/skills\/ultimate-frontend 0\.1\.0 -> /);
  assert.equal(marker(old).version, version);
  assert.equal(marker(legacy).version, version);
  assert.match(s.run('update').stdout, /Already installed/);
});

test('update keeps local edits unless forced, and then keeps a backup outside the skills folder', t => {
  const s = sandbox(t);
  s.run('install', '-a', 'claude');
  const dir = join(s.cwd, '.claude/skills', skill);
  writeFileSync(join(dir, 'references/interaction.md'), 'my notes');
  setMarkerVersion(dir, '0.1.0');

  let r = s.run('update');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /local edits/);
  assert.equal(readFileSync(join(dir, 'references/interaction.md'), 'utf8'), 'my notes');
  assert.match(s.run('list').stdout, /edited locally/);

  r = s.run('update', '--force');
  assert.equal(r.status, 0, r.stderr);
  assert.notEqual(readFileSync(join(dir, 'references/interaction.md'), 'utf8'), 'my notes');
  const backups = readdirSync(join(s.cwd, '.claude')).filter(n => n.startsWith('.ultimate-frontend-backup-'));
  assert.equal(backups.length, 1);
  assert.equal(readFileSync(join(s.cwd, '.claude', backups[0], 'references/interaction.md'), 'utf8'), 'my notes');
  assert.deepEqual(readdirSync(join(s.cwd, '.claude/skills')), [skill]);
});

test('update leaves links, newer copies and other skills alone', t => {
  const s = sandbox(t);
  s.run('install', '-a', 'claude', '-g');
  pretendRelease(join(s.home, '.claude/skills', skill), '99.0.0');

  const other = join(s.cwd, '.cursor/skills', skill);
  mkdirSync(other, { recursive: true });
  writeFileSync(join(other, 'SKILL.md'), '---\nname: something-else\n---\n');

  if (process.platform !== 'win32') {
    mkdirSync(join(s.home, '.gemini/skills'), { recursive: true });
    symlinkSync(join(root, 'skills', skill), join(s.home, '.gemini/skills', skill));
  }
  const r = s.run('update');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /has newer 99\.0\.0/);
  assert.match(r.stderr, /different skill/);
  assert.equal(readFileSync(join(other, 'SKILL.md'), 'utf8'), '---\nname: something-else\n---\n');
  if (process.platform !== 'win32') {
    assert.match(r.stdout, /is a link/);
    assert.ok(lstatSync(join(s.home, '.gemini/skills', skill)).isSymbolicLink());
  }
});

test('dry run reports the plan and writes nothing', t => {
  const s = sandbox(t);
  const r = s.run('install', '--all', '-g', '-p', '--dry-run');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Would be installed/);
  assert.deepEqual(readdirSync(s.cwd), []);
  assert.deepEqual(readdirSync(s.home), []);
});

test('uninstall removes untouched copies and names agents that shared the folder', t => {
  const s = sandbox(t);
  s.run('install', '-a', 'codex,windsurf');
  const r = s.run('uninstall', '-a', 'codex');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /also read by: .*cline/);
  assert.ok(!existsSync(join(s.cwd, '.agents/skills', skill)));
  assert.ok(existsSync(join(s.cwd, '.windsurf/skills', skill)));
  assert.match(s.run('uninstall').stderr, /No interactive terminal/);
});

test('rejects unknown agents and arguments before writing', t => {
  const s = sandbox(t);
  assert.match(s.run('install', '-a', 'nope').stderr, /Unknown agent: nope/);
  assert.match(s.run('install', '--bogus').stderr, /Unknown argument/);
  assert.match(s.run('agents').stdout, /windsurf\s+\.windsurf\/skills\//);
  assert.deepEqual(readdirSync(s.cwd), []);
});

test('check and install report a newer npm release; the notice can be turned off', async t => {
  const s = sandbox(t);
  const server = createServer((_, res) => res.end(JSON.stringify({ version: '99.0.0' })));
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const env = { ...s.env, ULTIMATE_FRONTEND_NO_UPDATE_CHECK: '', ULTIMATE_FRONTEND_UPDATE_URL: `http://127.0.0.1:${server.address().port}/` };
  const run = (...args) => new Promise(resolve => execFile(process.execPath, [cli, ...args], { cwd: s.cwd, env }, (err, stdout, stderr) => resolve({ stdout, stderr })));

  assert.match((await run('check')).stdout, /Update available: .* -> 99\.0\.0\nRun: npx ultimate-frontend@latest update/);
  assert.match((await run('install', '-a', 'pi')).stderr, /Ultimate Frontend 99\.0\.0 is available/);
  assert.doesNotMatch((await run('list', '--no-update-check')).stderr, /available/);
});
